import os
import sys
import types
import unittest
from unittest.mock import Mock, patch

from device_edge.config import EdgeConfig
from device_edge.run_edge import check_database


class CheckDatabaseTests(unittest.TestCase):
    def setUp(self):
        self.config = EdgeConfig(
            edge_id="test",
            device_ip="127.0.0.1",
            agent_version="test",
            database_host="127.0.0.1",
            database_port=3307,
            database_name="HDQC",
            database_user="edge",
            database_password_env="TEST_MYSQL_PASSWORD",
        )

    def test_checks_connection_with_configured_password_environment(self):
        cursor = Mock()
        cursor.fetchone.return_value = (1,)
        connection = Mock()
        connection.cursor.return_value = cursor
        connector = types.ModuleType("mysql.connector")
        connector.connect = Mock(return_value=connection)
        mysql = types.ModuleType("mysql")
        mysql.connector = connector
        with patch.object(sys, "modules", {**sys.modules, "mysql": mysql, "mysql.connector": connector}), patch.dict(
            os.environ, {"TEST_MYSQL_PASSWORD": "secret"}
        ), patch("device_edge.run_edge.load_config", return_value=self.config):
            check_database("config.json")

        connector.connect.assert_called_once_with(
            host="127.0.0.1",
            port=3307,
            database="HDQC",
            user="edge",
            password="secret",
            connection_timeout=8,
            use_pure=True,
        )
        cursor.execute.assert_called_once_with("SELECT 1")
        connection.close.assert_called_once()

    def test_requires_password_environment_variable(self):
        with patch.dict(os.environ, {}, clear=True), patch("device_edge.run_edge.load_config", return_value=self.config):
            with self.assertRaisesRegex(RuntimeError, "TEST_MYSQL_PASSWORD"):
                check_database("config.json")


if __name__ == "__main__":
    unittest.main()
