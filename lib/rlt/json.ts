/**
 * RLT theme files are "JSON with comments": `//` and block comments, trailing
 * commas and a UTF-8 BOM are accepted by Racing League Tools, so we accept them too.
 */
export function stripJsonComments(source: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (inString) {
      out += char;
      if (char === "\\") { out += source[i + 1] ?? ""; i++; continue; }
      if (char === "\"") inString = false;
      continue;
    }
    if (char === "\"") { inString = true; out += char; continue; }
    if (char === "/" && source[i + 1] === "/") {
      const end = source.indexOf("\n", i);
      i = end < 0 ? source.length : end - 1;
      continue;
    }
    if (char === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end < 0 ? source.length : end + 1;
      continue;
    }
    out += char;
  }
  return out;
}

function removeTrailingCommas(source: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (inString) {
      out += char;
      if (char === "\\") { out += source[i + 1] ?? ""; i++; continue; }
      if (char === "\"") inString = false;
      continue;
    }
    if (char === "\"") { inString = true; out += char; continue; }
    if (char === ",") {
      let j = i + 1;
      while (j < source.length && /\s/.test(source[j])) j++;
      if (source[j] === "}" || source[j] === "]") continue;
    }
    out += char;
  }
  return out;
}

export function parseLenientJson(source: string): unknown {
  const text = source.replace(/^\uFEFF/, "");
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(removeTrailingCommas(stripJsonComments(text)));
  }
}
