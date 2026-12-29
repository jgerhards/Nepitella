"""Restrict the Compose HTTPS listener before Gunicorn starts TLS."""

import os
from ipaddress import IPv4Address, IPv4Network

from gunicorn.workers.sync import SyncWorker


def client_network(host, cidr):
    address = IPv4Address(host)
    if address.is_loopback and not cidr:
        # Docker's loopback-only publication rewrites the host peer to a
        # bridge gateway. No LAN listener is requested in this mode.
        return None
    network = IPv4Network(cidr)
    private = ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
    if address not in network or not any(
        network.subnet_of(IPv4Network(block)) for block in private
    ):
        raise ValueError("Configure a private host and its local network.")
    return network


class PrivateWorker(SyncWorker):
    def init_process(self):
        self.network = client_network(
            os.environ["COOKBOOK_HOST"], os.environ.get("COOKBOOK_CIDR", "")
        )
        super().init_process()

    def handle(self, listener, client, addr):
        # The socket peer is known before any proxy headers are parsed.
        if self.network is not None:
            try:
                peer = IPv4Address(addr[0])
            except ValueError:
                client.close()
                return
            if not peer.is_loopback and peer not in self.network:
                client.close()
                return
        super().handle(listener, client, addr)
