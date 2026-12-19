"""Media preprocessing pipeline for images (Pillow) and videos (FFmpeg)."""

import shutil
import subprocess
from pathlib import Path


def build_video_transcode_cmd(
    input_path: str,
    output_path: str,
    *,
    trim_start_sec: float = 0.0,
    max_duration_sec: float | None = None,
    aspect_width: int = 1280,
    aspect_height: int = 720,
) -> list[str]:
    """Build an FFmpeg command that strips metadata, re-encodes, and fits target dimensions."""
    cmd = ["ffmpeg", "-y"]
    if trim_start_sec > 0:
        cmd.extend(["-ss", str(trim_start_sec)])
    cmd.extend(["-i", input_path])
    if max_duration_sec and max_duration_sec > 0:
        cmd.extend(["-t", str(max_duration_sec)])
    vf = (
        f"scale={aspect_width}:{aspect_height}:force_original_aspect_ratio=decrease,"
        f"pad={aspect_width}:{aspect_height}:(ow-iw)/2:(oh-ih)/2"
    )
    cmd.extend(
        [
            "-map_metadata",
            "-1",
            "-vf",
            vf,
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "23",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            output_path,
        ]
    )
    return cmd


def process_image_strip_exif(input_path: str, output_path: str, *, quality: int = 92) -> str:
    """Strip EXIF metadata and re-save an image so it avoids raw duplicate hashes."""
    try:
        from PIL import Image  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Pillow is not installed. Run `uv add pillow` "
            "(or `pip install pillow`) for image processing."
        ) from exc

    src = Path(input_path)
    dst = Path(output_path)
    dst.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as img:
        clean = img.convert("RGB") if dst.suffix.lower() in {".jpg", ".jpeg"} else img.copy()
        clean.save(dst, quality=quality, optimize=True)
    return str(dst)


def extract_video_keyframes(input_path: str, output_dir: str, *, count: int = 3) -> list[str]:
    """Extract evenly spaced keyframes from a video for multimodal AI CLI understanding."""
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg binary not found in PATH.")

    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    pattern = str(out_dir / "frame_%02d.jpg")
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        input_path,
        "-vf",
        "fps=1/5,scale=1024:-1",
        "-frames:v",
        str(max(1, count)),
        pattern,
    ]
    completed = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if completed.returncode != 0:
        raise RuntimeError(f"ffmpeg keyframe extraction failed: {completed.stderr[:300]}")
    return sorted(str(p) for p in out_dir.glob("frame_*.jpg"))


def transcode_video(
    input_path: str,
    output_path: str,
    *,
    trim_start_sec: float = 0.0,
    max_duration_sec: float | None = None,
    aspect_width: int = 1280,
    aspect_height: int = 720,
) -> str:
    """Transcode a video with metadata stripped and normalized aspect ratio."""
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg binary not found in PATH.")

    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    cmd = build_video_transcode_cmd(
        input_path,
        output_path,
        trim_start_sec=trim_start_sec,
        max_duration_sec=max_duration_sec,
        aspect_width=aspect_width,
        aspect_height=aspect_height,
    )
    completed = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if completed.returncode != 0:
        raise RuntimeError(f"ffmpeg transcode failed: {completed.stderr[:300]}")
    return output_path
