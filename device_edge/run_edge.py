import argparse
import os
from pathlib import Path

from .config import copy_example_config, load_config
from .local_service import create_app


def run_service(config_path: str, host: str, port: int) -> None:
    import uvicorn

    from .deployment_guard import ensure_deployable, resolve_deployment

    config = load_config(config_path)
    # G6: refuse to start when the deployment profile, the listening address and
    # the cookie mode do not agree - a mismatch either breaks login silently or
    # downgrades session security.
    ensure_deployable(resolve_deployment(host))
    uvicorn.run(create_app(config), host=host, port=port)


def init_config(target: str) -> None:
    target_path = Path(target)
    if target_path.exists():
        raise FileExistsError(f"Config already exists: {target_path}")
    copy_example_config(target_path)
    print(f"created config: {target_path}")


def check_database(config_path: str) -> None:
    config = load_config(config_path)
    password = os.environ.get(config.database_password_env)
    if password is None:
        raise RuntimeError(f"未设置数据库密码环境变量：{config.database_password_env}")
    try:
        import mysql.connector
    except ImportError as exc:
        raise RuntimeError("未安装 MySQL Python 驱动") from exc

    try:
        connection = mysql.connector.connect(
            host=config.database_host,
            port=config.database_port,
            database=config.database_name,
            user=config.database_user,
            password=password,
            connection_timeout=8,
            use_pure=True,
        )
        try:
            cursor = connection.cursor()
            cursor.execute("SELECT 1")
            if cursor.fetchone() != (1,):
                raise RuntimeError("MySQL 已连接，但 SELECT 1 校验未通过")
            cursor.close()
        finally:
            connection.close()
    except mysql.connector.Error as exc:
        raise RuntimeError(f"MySQL 连接失败：{exc}") from None
    print(f"MySQL connection OK: {config.database_user}@{config.database_host}:{config.database_port}/{config.database_name}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Industrial chamber device-edge agent.")
    parser.add_argument("command", choices=["init-config", "check-db", "serve"])
    parser.add_argument("--config", default="device-edge.config.json")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    if args.command == "init-config":
        init_config(args.config)
    elif args.command == "check-db":
        try:
            check_database(args.config)
        except Exception as exc:
            parser.exit(2, f"MySQL connection check failed: {exc}\n")
    elif args.command == "serve":
        run_service(args.config, args.host, args.port)


if __name__ == "__main__":
    main()
