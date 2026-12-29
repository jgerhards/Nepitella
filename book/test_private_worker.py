from unittest import TestCase
from unittest.mock import Mock, patch

from gunicorn.workers.sync import SyncWorker

from .private_worker import PrivateWorker, client_network


class IntranetTests(TestCase):
    def test_require_local_network_for_lan_binding(self):
        self.assertIsNone(client_network("127.0.0.1", ""))
        for host, cidr in [
            ("10.0.0.8", ""),
            ("10.0.0.8", "10.0.1.0/24"),
            ("10.0.0.8", "0.0.0.0/0"),
            ("0.0.0.0", "0.0.0.0/0"),  # noqa: S104 - a rejected wildcard
            ("203.0.113.1", "203.0.113.0/24"),
            ("::", "::/0"),
        ]:
            with self.subTest(host=host), self.assertRaises(ValueError):
                client_network(host, cidr)

    def test_reject_outside_peers_before_tls(self):
        worker = object.__new__(PrivateWorker)
        worker.network = client_network("10.0.0.8", "10.0.0.0/24")
        for peer in (
            "127.0.0.1",
            "10.0.0.7",
            "10.0.1.7",
            "203.0.113.4",
            "::1",
            "invalid",
        ):
            with self.subTest(peer=peer), patch.object(SyncWorker, "handle") as handle:
                client = Mock()
                worker.handle(None, client, (peer, 1234))
                if peer in ("127.0.0.1", "10.0.0.7"):
                    handle.assert_called_once()
                    client.close.assert_not_called()
                else:
                    handle.assert_not_called()
                    client.close.assert_called_once()
