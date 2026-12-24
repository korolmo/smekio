export const Pdf = (() => {
  function layout(w: number, h: number, { format = "a4", orientation = "auto", margin = 10 } = {}) {
    if (format === "photo") {
      const width = (w * 297) / Math.max(w, h),
        height = (h * 297) / Math.max(w, h);
      if (Math.min(width, height) < 1) throw Error("Слишком узкая страница. Выберите A4.");
      return { width, height, x: 0, y: 0, w: width, h: height };
    }
    const wide = orientation === "auto" ? w > h : orientation === "landscape";
    const width = wide ? 297 : 210,
      height = wide ? 210 : 297;
    const k = Math.min((width - 2 * margin) / w, (height - 2 * margin) / h);
    return { width, height, x: (width - w * k) / 2, y: (height - h * k) / 2, w: w * k, h: h * k };
  }
  // All structural text is ASCII. Blob.size counts binary streams in bytes.
  function write(
    pages: {
      blob: Blob;
      w: number;
      h: number;
      box: { width: number; height: number; w: number; h: number; x: number; y: number };
    }[],
  ) {
    const mm = (n: number) => ((n * 72) / 25.4).toFixed(5);
    const parts: (string | Blob)[] = [],
      offsets = [0];
    let length = 0;
    function append(piece: string | Blob) {
      parts.push(piece);
      length += typeof piece === "string" ? piece.length : piece.size;
    }
    function object(...pieces: (string | Blob)[]) {
      const id = offsets.length;
      offsets.push(length);
      append(id + " 0 obj\n");
      pieces.forEach(append);
      append("\nendobj\n");
    }
    append("%PDF-1.4\n");
    append(new Blob([new Uint8Array([37, 226, 227, 207, 211, 10])]));
    object("<< /Type /Catalog /Pages 2 0 R >>");
    object(
      "<< /Type /Pages /Count " +
        pages.length +
        " /Kids [" +
        pages.map((_, i) => 3 + 3 * i + " 0 R").join(" ") +
        "] >>",
    );
    for (const { blob, w, h, box: b } of pages) {
      const id = offsets.length;
      object(
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
          mm(b.width) +
          " " +
          mm(b.height) +
          "] /Resources << /XObject << /Photo " +
          (id + 2) +
          " 0 R >> >> /Contents " +
          (id + 1) +
          " 0 R >>",
      );
      const draw =
        "q " + mm(b.w) + " 0 0 " + mm(b.h) + " " + mm(b.x) + " " + mm(b.y) + " cm /Photo Do Q\n";
      object("<< /Length " + draw.length + " >>\nstream\n", draw, "endstream");
      object(
        "<< /Type /XObject /Subtype /Image /Width " +
          w +
          " /Height " +
          h +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
          blob.size +
          " >>\nstream\n",
        blob,
        "\nendstream",
      );
    }
    const xref = length;
    append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
    for (const pos of offsets.slice(1)) append(String(pos).padStart(10, "0") + " 00000 n \n");
    append(
      "trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n",
    );
    return new Blob(parts, { type: "application/pdf" });
  }
  function addSize(total: number, size: number) {
    if (total + size > 64 * 1024 * 1024)
      throw Error(
        "Объём изображений превысил 64 МиБ. Уберите часть фото или выберите уменьшенные копии.",
      );
    return total + size;
  }
  return { layout, write, addSize };
})();
