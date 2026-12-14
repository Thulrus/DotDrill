export interface ArPoint { x: number; y: number }
export interface ArMarker { id: number; corners: ArPoint[]; hammingDistance: number }
export interface ArImage { width: number; height: number; data: Uint8ClampedArray | Uint8Array }
export declare const AR: {
  Detector: new (config?: { dictionaryName?: string; maxHammingDistance?: number }) => {
    detect(image: ArImage): ArMarker[];
  };
  Dictionary: new (name: string) => { codeList: string[]; markSize: number; nBits: number; generateSVG(id: number): string };
};
export declare const CV: unknown;
