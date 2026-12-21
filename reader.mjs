import {
  Worker,
  workerData,
  parentPort,
  isMainThread,
} from "node:worker_threads";
import fs from "node:fs";
import path from "node:path";
import { unzipSync } from "fflate";
import { SaxesParser } from "saxes";
const max = 40000;
function office(bytes, ext) {
  let size = 0;
  const names = {
    docx: /^word\/document\.xml$/,
    pptx: /^ppt\/slides\/slide\d+\.xml$/,
    xlsx: /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/,
  };
  const files = unzipSync(bytes, {
    filter: (e) => {
      if (!names[ext].test(e.name)) return false;
      if ((size += e.originalSize) > 32 * 1024 * 1024)
        throw Error("文档解压后过大");
      return true;
    },
  });
  const shared = [];
  let text = "";
  for (const name of Object.keys(files).sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  )) {
    const strings = name === "xl/sharedStrings.xml";
    if (!strings && ext !== "docx")
      text += "\n[" + path.basename(name, ".xml") + "]\n";
    const parser = new SaxesParser();
    let cell = "",
      type = "",
      field = "",
      ref = "";
    parser.on("doctype", () => {
      throw Error("不支持文档类型声明");
    });
    parser.on("opentag", (tag) => {
      const n = tag.name.split(":").pop();
      if (n === "c" || n === "si") {
        cell = "";
        type = tag.attributes.t;
        ref = tag.attributes.r || "";
      }
      if (n === "t" || n === "v") field = n;
      if (n === "tab") text += "\t";
      if (n === "br") text += "\n";
    });
    parser.on("text", (v) => {
      if (field) {
        if (ext === "xlsx") cell += v;
        else text += v;
      }
    });
    parser.on("closetag", (tag) => {
      const n = tag.name.split(":").pop();
      if (n === field) field = "";
      if (n === "si") shared.push(cell);
      if (n === "c" && cell)
        text +=
          ref +
          "=" +
          (type === "s" ? (shared[Number(cell)] ?? "") : cell) +
          "\t";
      if (n === "p" || n === "row") text += "\n";
    });
    parser.write(new TextDecoder().decode(files[name])).close();
  }
  return text;
}
export async function extract(bytes, name, offset = 0) {
  const ext = path.extname(name).toLowerCase().slice(1);
  let text;
  if (ext === "pdf") {
    const { extractText } = await import("unpdf");
    text = (await extractText(new Uint8Array(bytes), { mergePages: true }))
      .text;
  } else if (["docx", "pptx", "xlsx"].includes(ext)) text = office(bytes, ext);
  else {
    const encoding =
      bytes[0] === 255 && bytes[1] === 254
        ? "utf-16le"
        : bytes[0] === 254 && bytes[1] === 255
          ? "utf-16be"
          : "utf-8";
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    if (/[\x00-\x08\x0b\x0e-\x1f]/.test(text)) throw Error("二进制文件");
  }
  text = text.trim();
  if (!text) throw Error("无文字");
  return { text: text.slice(offset, offset + max), length: text.length };
}
export function readSelected(file, dataDir, offset = 0) {
  const real = fs.realpathSync.native(file);
  if (
    !/^[a-z]:\\/i.test(real) ||
    real.toLowerCase() !== path.resolve(file).toLowerCase() ||
    real.toLowerCase().startsWith(path.resolve(dataDir).toLowerCase() + "\\") ||
    real
      .split(/[\\/]/)
      .some((n) =>
        /^(\.git|\.ssh|\.aws|\.codex|\.gemini|\.env(?:\..*)?|\.npmrc|\.netrc|auth\.json|credentials\.json|id_rsa|id_ed25519|.*\.(?:key|pfx|pem|p12))$/i.test(
          n,
        ),
      )
  )
    throw Error("不能分享受保护的文件或链接");
  const stat = fs.lstatSync(real);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 10485760)
    throw Error("请选择 10 MB 以内的普通文件");
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./reader.mjs", import.meta.url), {
      workerData: { file: real, offset },
      resourceLimits: { maxOldGenerationSizeMb: 192 },
    });
    const timeout = setTimeout(() => {
      worker.terminate();
      reject(Error("文件解析超时"));
    }, 20000);
    const fail = () =>
      reject(
        Error("未能提取正文，请选择文本、代码、文字版 PDF、DOCX、XLSX 或 PPTX"),
      );
    worker.once("message", (v) => (v?.text ? resolve(v) : fail()));
    worker.once("error", fail);
    worker.once("exit", () => {
      clearTimeout(timeout);
      fail();
    });
  });
}
if (!isMainThread && workerData?.file) {
  const name = path.basename(workerData.file);
  const bytes = fs.readFileSync(workerData.file);
  parentPort.postMessage({
    name,
    ...(await extract(bytes, name, workerData.offset)),
  });
}
