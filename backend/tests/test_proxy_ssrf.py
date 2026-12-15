import socket
import unittest
from unittest.mock import patch
from fastapi import HTTPException

from app.services.proxy_service import validate_proxy_url


def _fake_addrinfo(*ips: str):
    def _resolver(host, port, type=0):
        rows = []
        for ip in ips:
            family = socket.AF_INET6 if ":" in ip else socket.AF_INET
            sockaddr = (ip, port, 0, 0) if family == socket.AF_INET6 else (ip, port)
            rows.append((family, socket.SOCK_STREAM, 6, "", sockaddr))
        return rows
    return _resolver


class ProxySsrfDnsTests(unittest.TestCase):
    def test_blocks_direct_private_and_loopback_ips(self):
        for bad in [
            "http://127.0.0.1/secret",
            "http://10.0.0.5/admin",
            "http://172.16.0.1/",
            "http://192.168.1.1/",
            "http://169.254.169.254/latest/meta-data/",
            "http://[::1]/",
            "http://[::ffff:127.0.0.1]/",
            "http://0.0.0.0/",
        ]:
            with self.subTest(url=bad):
                with self.assertRaises(HTTPException) as ctx:
                    validate_proxy_url(bad)
                self.assertEqual(ctx.exception.status_code, 400)

    def test_blocks_local_domain_suffixes(self):
        for bad in [
            "http://localhost/test",
            "http://api.localhost/test",
            "http://printer.local/",
            "http://metadata.google.internal/computeMetadata/v1/",
        ]:
            with self.subTest(url=bad):
                with self.assertRaises(HTTPException) as ctx:
                    validate_proxy_url(bad)
                self.assertEqual(ctx.exception.status_code, 400)

    def test_blocks_hostname_resolving_to_private_network(self):
        cases = [
            ("127.0.0.1",),
            ("10.1.2.3",),
            ("192.168.0.10",),
            ("169.254.169.254",),
            ("::1",),
            ("::ffff:127.0.0.1",),
            ("93.184.216.34", "10.0.0.1"),
        ]
        for resolved_ips in cases:
            with self.subTest(resolved_ips=resolved_ips):
                with patch("socket.getaddrinfo", side_effect=_fake_addrinfo(*resolved_ips)):
                    with self.assertRaises(HTTPException) as ctx:
                        validate_proxy_url("https://evil-rebind.example.com/manga")
                    self.assertEqual(ctx.exception.status_code, 400)

    def test_blocks_unresolvable_hostname(self):
        with patch("socket.getaddrinfo", side_effect=socket.gaierror("Name or service not known")):
            with self.assertRaises(HTTPException) as ctx:
                validate_proxy_url("https://nonexistent.invalid/page")
            self.assertEqual(ctx.exception.status_code, 400)

    def test_allows_hostname_resolving_to_public_ips(self):
        with patch(
            "socket.getaddrinfo",
            side_effect=_fake_addrinfo("93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"),
        ):
            validate_proxy_url("https://example.com/chapter-1")


if __name__ == "__main__":
    unittest.main()
