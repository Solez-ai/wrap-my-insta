/**
 * Lightweight, zero-dependency, ZIP & ZIP64 Central Directory Reader
 * Uses File.slice() so even 5-10+ GB Instagram export ZIPs open in milliseconds
 * without loading media files (videos/photos) into RAM!
 */
(function (global) {
  const SIG_EOCD = 0x06054b50;
  const SIG_ZIP64_EOCD = 0x06064b50;
  const SIG_ZIP64_LOC = 0x07064b50;
  const SIG_CD_FILE = 0x02014b50;
  const SIG_LOCAL_FILE = 0x04034b50;

  const textDecoder = new TextDecoder("utf-8", { fatal: false });

  function getUint64(dv, offset) {
    const lo = dv.getUint32(offset, true);
    const hi = dv.getUint32(offset + 4, true);
    return hi * 4294967296 + lo;
  }

  async function readSlice(file, start, end) {
    const clampedStart = Math.max(0, start);
    const clampedEnd = Math.min(file.size, end);
    const buf = await file.slice(clampedStart, clampedEnd).arrayBuffer();
    return new DataView(buf);
  }

  /**
   * Parse ZIP Central Directory directly from disk/File handle.
   * Returns array of entry descriptors: { name, method, compSize, uncompSize, localOffset }
   */
  async function listEntries(file) {
    if (!file || file.size < 22) {
      throw new Error("File is too small to be a valid ZIP archive.");
    }

    // Search backwards for End of Central Directory (max comment size = 65535)
    const searchLen = Math.min(file.size, 65557);
    const tailStart = file.size - searchLen;
    const tail = await readSlice(file, tailStart, file.size);

    let eocdPos = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) {
      if (tail.getUint32(i, true) === SIG_EOCD) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos === -1) {
      throw new Error("Could not find ZIP End of Central Directory. Make sure this is an uncorrupted .zip file.");
    }

    let totalEntries = tail.getUint16(eocdPos + 10, true);
    let cdSize = tail.getUint32(eocdPos + 12, true);
    let cdOffset = tail.getUint32(eocdPos + 16, true);

    // Check for ZIP64 locator immediately before EOCD
    if (
      cdOffset === 0xffffffff ||
      cdSize === 0xffffffff ||
      totalEntries === 0xffff
    ) {
      const locPos = eocdPos - 20;
      if (locPos >= 0 && tail.getUint32(locPos, true) === SIG_ZIP64_LOC) {
        const z64EocdOffset = getUint64(tail, locPos + 8);
        const z64Dv = await readSlice(file, z64EocdOffset, z64EocdOffset + 56);
        if (z64Dv.getUint32(0, true) !== SIG_ZIP64_EOCD) {
          throw new Error("Invalid ZIP64 End of Central Directory.");
        }
        totalEntries = getUint64(z64Dv, 32);
        cdSize = getUint64(z64Dv, 40);
        cdOffset = getUint64(z64Dv, 48);
      }
    }

    // Sanity check central directory size (should only be a few MB even for 10 GB archives)
    const cdDv = await readSlice(file, cdOffset, cdOffset + cdSize);
    const entries = [];
    let pos = 0;

    while (pos + 46 <= cdDv.byteLength) {
      if (cdDv.getUint32(pos, true) !== SIG_CD_FILE) break;

      const flags = cdDv.getUint16(pos + 8, true);
      const method = cdDv.getUint16(pos + 10, true);
      let compSize = cdDv.getUint32(pos + 20, true);
      let uncompSize = cdDv.getUint32(pos + 24, true);
      const nameLen = cdDv.getUint16(pos + 28, true);
      const extraLen = cdDv.getUint16(pos + 30, true);
      const commentLen = cdDv.getUint16(pos + 32, true);
      let localOffset = cdDv.getUint32(pos + 42, true);

      const nameBytes = new Uint8Array(cdDv.buffer, cdDv.byteOffset + pos + 46, nameLen);
      const name = textDecoder.decode(nameBytes).replace(/\\/g, "/");

      // Parse ZIP64 extra field if needed
      if (
        compSize === 0xffffffff ||
        uncompSize === 0xffffffff ||
        localOffset === 0xffffffff
      ) {
        let ep = pos + 46 + nameLen;
        const extraEnd = ep + extraLen;
        while (ep + 4 <= extraEnd && ep + 4 <= cdDv.byteLength) {
          const hid = cdDv.getUint16(ep, true);
          const hsz = cdDv.getUint16(ep + 2, true);
          if (hid === 0x0001) {
            let zp = ep + 4;
            if (uncompSize === 0xffffffff && zp + 8 <= extraEnd) {
              uncompSize = getUint64(cdDv, zp);
              zp += 8;
            }
            if (compSize === 0xffffffff && zp + 8 <= extraEnd) {
              compSize = getUint64(cdDv, zp);
              zp += 8;
            }
            if (localOffset === 0xffffffff && zp + 8 <= extraEnd) {
              localOffset = getUint64(cdDv, zp);
              zp += 8;
            }
            break;
          }
          ep += 4 + hsz;
        }
      }

      if (!name.endsWith("/")) {
        entries.push({
          name,
          flags,
          method,
          compSize,
          uncompSize,
          localOffset,
        });
      }

      pos += 46 + nameLen + extraLen + commentLen;
    }

    return entries;
  }

  /**
   * Read and decompress a single entry's raw Uint8Array using native DecompressionStream.
   * Never touches any other bytes in the ZIP!
   */
  async function extractBytes(file, entry) {
    const lh = await readSlice(file, entry.localOffset, entry.localOffset + 30);
    if (lh.getUint32(0, true) !== SIG_LOCAL_FILE) {
      throw new Error(`Corrupt local header for ${entry.name}`);
    }
    const localNameLen = lh.getUint16(26, true);
    const localExtraLen = lh.getUint16(28, true);
    const dataStart = entry.localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + entry.compSize;

    const compBlob = file.slice(dataStart, dataEnd);

    if (entry.method === 0) {
      // Stored (uncompressed)
      return new Uint8Array(await compBlob.arrayBuffer());
    }
    if (entry.method === 8) {
      // Deflate (raw) via native browser DecompressionStream
      if (typeof DecompressionStream === "undefined") {
        throw new Error(
          "Your browser does not support native DecompressionStream. Please use Chrome 80+, Edge 80+, Firefox 113+, or Safari 16.4+."
        );
      }
      const ds = new DecompressionStream("deflate-raw");
      const stream = compBlob.stream().pipeThrough(ds);
      const ab = await new Response(stream).arrayBuffer();
      return new Uint8Array(ab);
    }
    throw new Error(`Unsupported ZIP compression method (${entry.method}) for ${entry.name}`);
  }

  async function extractText(file, entry) {
    const bytes = await extractBytes(file, entry);
    return textDecoder.decode(bytes);
  }

  async function extractJSON(file, entry) {
    const txt = await extractText(file, entry);
    return JSON.parse(txt);
  }

  /**
   * Wrap a list of File objects from <input webkitdirectory> with the same API.
   */
  function createFolderAdapter(fileList) {
    const map = new Map();
    const entries = [];
    for (const f of fileList) {
      const rel = (f.webkitRelativePath || f.name).replace(/\\/g, "/");
      const norm = rel.includes("/") ? rel.split("/").slice(1).join("/") : rel;
      map.set(norm, f);
      entries.push({
        name: norm,
        method: -1,
        compSize: f.size,
        uncompSize: f.size,
        localOffset: 0,
        _file: f,
      });
    }
    return {
      isFolder: true,
      totalBytes: entries.reduce((a, b) => a + b.uncompSize, 0),
      entries,
      async readBytes(entry) {
        return new Uint8Array(await entry._file.arrayBuffer());
      },
      async readText(entry) {
        return entry._file.text();
      },
      async readJSON(entry) {
        return JSON.parse(await entry._file.text());
      },
    };
  }

  async function createZipAdapter(file) {
    const entries = await listEntries(file);
    return {
      isFolder: false,
      totalBytes: file.size,
      entries,
      async readBytes(entry) {
        return extractBytes(file, entry);
      },
      async readText(entry) {
        return extractText(file, entry);
      },
      async readJSON(entry) {
        return extractJSON(file, entry);
      },
    };
  }

  global.ZipReader = {
    createZipAdapter,
    createFolderAdapter,
  };
})(window);
