import { api } from "@/lib/backend";

export type GreenParams = { N: number; xmin: number; xmax: number; ymin: number; ymax: number; eps: number };

export type GreenRing = {
  n: number;
  flux: number;
  zeros: number;
  tau: number;
  prime: boolean;
  product: number | null;
  ring: { x: number[]; y: number[]; z: number[] };
  arrows: { x: number[]; y: number[]; z: number[]; dn: number[]; ux: number[]; uy: number[] };
};

export type GreenResult = {
  N: number;
  eps: number;
  floor: number;
  x: number[];
  y: number[];
  z: number[][];
  rings: GreenRing[];
};

export const DEFAULT_GREEN: GreenParams = { N: 24, xmin: 1.5, xmax: 24.5, ymin: -1.6, ymax: 1.6, eps: 0.35 };

export const computeGreen = (p: GreenParams) =>
  api<GreenResult>("/api/green", { method: "POST", body: JSON.stringify(p) });
