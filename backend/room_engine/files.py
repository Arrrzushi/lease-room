"""Text out of a PDF, Word or text file. The bytes are read in memory and never written down."""

from __future__ import annotations

import io
from zipfile import BadZipFile

from docx import Document
from docx.opc.exceptions import PackageNotFoundError
from pypdf import PdfReader
from pypdf.errors import PyPdfError


class CannotRead(Exception):
    """Carries a message that is safe to show."""


def read_file(name: str, data: bytes) -> str:
    kind = name.lower().rsplit(".", 1)[-1]
    if data.startswith(b"%PDF"):
        text = _pdf(data)
    elif kind == "docx":
        text = _docx(data)
    elif kind in {"txt", "text", "md"}:
        text = data.decode("utf-8", errors="replace")
    else:
        raise CannotRead("Room reads PDF, Word (.docx) and plain text files.")
    if len(text.strip()) < 60:
        raise CannotRead("This file has no text in it. If it is a scan or a photo, type or paste the words instead.")
    return text


def _pdf(data: bytes) -> str:
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise CannotRead("This PDF has a password. Save a copy without one and try again.")
        return "\n".join(page.extract_text() for page in reader.pages)
    except (PyPdfError, ValueError, KeyError) as e:
        raise CannotRead("This PDF could not be opened. It may be damaged.") from e


def _docx(data: bytes) -> str:
    try:
        return "\n\n".join(p.text for p in Document(io.BytesIO(data)).paragraphs)
    except (BadZipFile, PackageNotFoundError, KeyError, ValueError) as e:
        raise CannotRead("This Word file could not be opened. It may be damaged.") from e
