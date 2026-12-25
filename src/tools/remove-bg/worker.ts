import { env, InferenceSession, Tensor } from "onnxruntime-web/wasm";
import wasmUrl from "../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import moduleUrl from "../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
import modelUrl from "../../assets/u2netp.onnx?url";
import { maskPixels, modelInput, side } from "./model";

async function load(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw Error();
  return new Uint8Array(await response.arrayBuffer());
}

let session: InferenceSession | undefined;

self.onmessage = async ({ data }: MessageEvent<Uint8ClampedArray>) => {
  let message = "Не удалось загрузить модель. Проверьте подключение и повторите попытку.";
  try {
    if (!session) {
      const [model, wasm] = await Promise.all([load(modelUrl), load(wasmUrl)]);
      message = "Не удалось запустить модель. Попробуйте обновить браузер или открыть фото на другом устройстве.";
      env.wasm.numThreads = 1;
      env.wasm.wasmPaths = { mjs: new URL(moduleUrl, self.location.href).href };
      env.wasm.wasmBinary = wasm;
      session = await InferenceSession.create(model, { executionProviders: ["wasm"] });
    }
    self.postMessage({ progress: "Отделяем объект от фона…" });
    message = "Не удалось запустить модель. Попробуйте обновить браузер или открыть фото на другом устройстве.";
    const output = session.outputNames[0];
    const input = new Tensor("float32", modelInput(data), [1, 3, side, side]);
    const result = await session.run({ [session.inputNames[0]]: input }, [output]);
    const values = result[output].data;
    if (!(values instanceof Float32Array) || values.length !== side * side) throw Error();
    message = "Не удалось выделить объект. Выберите фото с более чётким контуром.";
    const pixels = maskPixels(values);
    self.postMessage({ pixels }, { transfer: [pixels.buffer] });
  } catch { self.postMessage({ error: message }); }
};
