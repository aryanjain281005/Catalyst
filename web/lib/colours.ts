export const MAX_COLOURS = 6;

const channel = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
export const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c);
/** Whichever of near-black and white reads better on this colour. */
export const textOn = (paper: string) => (contrast(paper, "#15103d") >= contrast(paper, "#ffffff") ? "#15103d" : "#ffffff");
