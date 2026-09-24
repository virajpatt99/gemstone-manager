/** MIT-licensed qrcode-generator (Kazuhiko Arase) — vendored in ./vendor/qrcode-generator.js */
// @ts-expect-error vendored CommonJS module
import qrcodeFactory from "./vendor/qrcode-generator.js";

type ErrorLevel = "L" | "M" | "Q" | "H";

type QrInstance = {
  addData: (data: string) => void;
  make: () => void;
  getModuleCount: () => number;
  isDark: (row: number, col: number) => boolean;
};

export function stickerQrSvg(data: string, sizeMm: number, errorLevel: ErrorLevel = "L"): string {
  const qr = qrcodeFactory(0, errorLevel) as QrInstance;
  qr.addData(data);
  qr.make();
  const modules = qr.getModuleCount();
  const cell = sizeMm / modules;
  const parts: string[] = [];
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (qr.isDark(row, col)) {
        const x = col * cell;
        const y = row * cell;
        parts.push(
          `<rect x="${x.toFixed(4)}" y="${y.toFixed(4)}" width="${cell.toFixed(4)}" height="${cell.toFixed(4)}" fill="#000"/>`,
        );
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sizeMm} ${sizeMm}" width="${sizeMm}mm" height="${sizeMm}mm" shape-rendering="crispEdges">${parts.join("")}</svg>`;
}
