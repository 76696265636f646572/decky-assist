import struct

import pytest

from lib.screenshot import crop_png_right


def _make_rgba_png(width: int, height: int) -> bytes:
    import subprocess
    import tempfile

    with tempfile.TemporaryDirectory() as temp_dir:
        output_path = f"{temp_dir}/test.png"
        result = subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "rgba",
                "-s",
                f"{width}x{height}",
                "-i",
                "/dev/zero",
                "-frames:v",
                "1",
                output_path,
            ],
            capture_output=True,
            check=False,
        )
        if result.returncode != 0:
            pytest.skip("ffmpeg unavailable for PNG test fixture")
        with open(output_path, "rb") as handle:
            return handle.read()


def _png_size(image_bytes: bytes) -> tuple[int, int]:
    return struct.unpack(">II", image_bytes[16:24])


@pytest.mark.skipif(not __import__("shutil").which("ffmpeg"), reason="ffmpeg required")
def test_crop_png_right_removes_pixels_from_right_edge():
    source = _make_rgba_png(8, 2)
    cropped = crop_png_right(source, 3)

    assert _png_size(cropped) == (5, 2)


def test_crop_png_right_noop_when_crop_is_zero():
    source = b"not-a-png"
    assert crop_png_right(source, 0) == source


def test_crop_png_right_noop_when_crop_exceeds_width():
    source = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16
    assert crop_png_right(source, 10) == source


def test_crop_png_right_handles_invalid_png():
    assert crop_png_right(b"not-a-png", 40) == b"not-a-png"
