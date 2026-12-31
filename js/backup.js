//========================
// Senda backup / restore
// ZIP: localStorage + Huella photos, diaries and plans
//========================

(function () {
    "use strict";

    const backupButton = document.getElementById("exportSendaBackup");
    const restoreButton = document.getElementById("restoreSendaBackup");
    const restoreInput = document.getElementById("sendaBackupFile");
    const status = document.getElementById("backupStatus");

    const textEncoder = new TextEncoder();
    const textDecoder = new TextDecoder();

    function setStatus(message, kind = "") {
        if (!status) return;
        status.textContent = message;
        status.dataset.kind = kind;
    }

    function collectSendaLocalStorage() {
        const values = {};
        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (key && key.toLowerCase().startsWith("senda")) {
                values[key] = localStorage.getItem(key);
            }
        }
        return values;
    }

    function crc32(bytes) {
        let crc = -1;
        for (let i = 0; i < bytes.length; i += 1) {
            crc ^= bytes[i];
            for (let j = 0; j < 8; j += 1) {
                crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
            }
        }
        return (crc ^ -1) >>> 0;
    }

    function dosDateTime(date = new Date()) {
        const year = Math.max(1980, date.getFullYear());
        return {
            time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
            date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
        };
    }

    function concatArrays(parts) {
        const total = parts.reduce((sum, part) => sum + part.length, 0);
        const result = new Uint8Array(total);
        let offset = 0;
        parts.forEach(function (part) {
            result.set(part, offset);
            offset += part.length;
        });
        return result;
    }

    function u16(value) {
        return new Uint8Array([value & 255, (value >>> 8) & 255]);
    }

    function u32(value) {
        return new Uint8Array([
            value & 255,
            (value >>> 8) & 255,
            (value >>> 16) & 255,
            (value >>> 24) & 255
        ]);
    }

    // Read large files in 1 MiB blocks; build an uncompressed ZIP out of Blob parts.
    async function blobCrc32(blob, onChunk) {
        let crc = -1;
        for (let offset = 0; offset < blob.size; offset += 1024 * 1024) {
            const bytes = new Uint8Array(await blob.slice(offset, offset + 1024 * 1024).arrayBuffer());
            for (const byte of bytes) {
                crc ^= byte;
                for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
            }
            onChunk?.(bytes.length);
            await new Promise(resolve => setTimeout(resolve, 0));
        }
        return (crc ^ -1) >>> 0;
    }

    async function createZip(files, onProgress) {
        const localParts = [], centralParts = [];
        let offset = 0, processed = 0;
        const stamp = dosDateTime();
        if (files.length > 65535) throw new Error("写真が多いためZIPの件数上限を超えています。");
        for (const file of files) {
            const name = textEncoder.encode(file.name);
            const data = file.data instanceof Blob ? file.data : new Blob([file.data]);
            if (data.size > 0xffffffff || offset + data.size + 30 + name.length > 0xffffffff || name.length > 65535)
                throw new Error("バックアップがZIPの容量上限を超えています。");
            const crc = await blobCrc32(data, bytes => { processed += bytes; onProgress?.(processed); });
            const localHeader = concatArrays([
                u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(stamp.time),u16(stamp.date),
                u32(crc),u32(data.size),u32(data.size),u16(name.length),u16(0),name
            ]);
            localParts.push(localHeader,data);
            centralParts.push(concatArrays([
                u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(stamp.time),u16(stamp.date),
                u32(crc),u32(data.size),u32(data.size),u16(name.length),u16(0),
                u16(0),u16(0),u16(0),u32(0),u32(offset),name
            ]));
            offset += localHeader.length + data.size;
        }
        const central = concatArrays(centralParts);
        if (offset + central.length + 22 > 0xffffffff) throw new Error("バックアップがZIPの容量上限を超えています。");
        const end = concatArrays([
            u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),
            u32(central.length),u32(offset),u16(0)
        ]);
        return new Blob([...localParts,central,end],{type:"application/zip"});
    }

    function readU16(view, offset) {
        return view.getUint16(offset, true);
    }

    function readU32(view, offset) {
        return view.getUint32(offset, true);
    }

    // Validate each ZIP entry without materializing the full archive in memory.
    async function parseZip(blob, onProgress) {
        const files = new Map(), local = new Map();
        let offset = 0;
        const invalid = () => new Error("バックアップファイルが壊れています。");
        async function read(at, size) {
            if (at < 0 || at + size > blob.size) throw invalid();
            return new Uint8Array(await blob.slice(at, at + size).arrayBuffer());
        }
        const header = async (at,size) => new DataView((await read(at,size)).buffer);
        const signature = async at => at + 4 <= blob.size ? readU32(await header(at,4),0) : 0;
        while (await signature(offset) === 0x04034b50) {
            const view = await header(offset,30);
            const flags=readU16(view,6),method=readU16(view,8),crc=readU32(view,14),compressed=readU32(view,18),size=readU32(view,22);
            const nameLength=readU16(view,26),extraLength=readU16(view,28);
            if (method!==0 || (flags & ~0x0800)!==0 || compressed!==size) throw new Error("このバックアップの圧縮方式には対応していません。");
            const nameStart=offset+30,dataStart=nameStart+nameLength+extraLength,end=dataStart+size;
            if (!nameLength || end>blob.size) throw invalid();
            const name=textDecoder.decode(await read(nameStart,nameLength));
            const data=blob.slice(dataStart,end);
            let checked=0;
            if (files.has(name) || await blobCrc32(data, bytes => { checked += bytes; onProgress?.(dataStart+checked); })!==crc) throw invalid();
            files.set(name,data);local.set(name,{offset,crc,size});
            offset=end;
        }
        const centralStart=offset,seen=new Set();
        while (await signature(offset) === 0x02014b50) {
            const view=await header(offset,46);
            const flags=readU16(view,8),method=readU16(view,10),crc=readU32(view,16),compressed=readU32(view,20),size=readU32(view,24);
            const nameLength=readU16(view,28),extraLength=readU16(view,30),commentLength=readU16(view,32),disk=readU16(view,34),localOffset=readU32(view,42);
            const end=offset+46+nameLength+extraLength+commentLength;
            if (!nameLength || end>blob.size || disk!==0 || method!==0 || (flags&~0x0800)!==0 || compressed!==size) throw invalid();
            const name=textDecoder.decode(await read(offset+46,nameLength)),record=local.get(name);
            if (!record || seen.has(name) || record.offset!==localOffset || record.crc!==crc || record.size!==size) throw invalid();
            seen.add(name);offset=end;
        }
        if (!files.size || offset+22>blob.size) throw invalid();
        const view = await header(offset,22);
        if (readU32(view,0)!==0x06054b50 || readU16(view,4)!==0 || readU16(view,6)!==0 ||
            readU16(view,8)!==files.size || readU16(view,10)!==files.size ||
            readU32(view,12)!==offset-centralStart || readU32(view,16)!==centralStart ||
            seen.size!==files.size || offset+22+readU16(view,20)!==blob.size) throw invalid();
        onProgress?.(blob.size);
        return files;
    }

    function replaceSendaLocalStorage(values) {
        Object.keys(collectSendaLocalStorage()).forEach(key => localStorage.removeItem(key));
        Object.entries(values).forEach(([key, value]) => {
            if (key.toLowerCase().startsWith("senda")) localStorage.setItem(key, value);
        });
    }

    function validDateKey(value) {
        if (!value) return true; // Older records can derive their date from createdAt.
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const date = new Date(value + "T00:00:00Z");
        return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10)===value;
    }

    function safeFileName(name) {
        return String(name || "image").replace(/[^a-zA-Z0-9._-]/g, "_");
    }

    async function exportBackup() {
        if (!window.SendaHuella) {
            setStatus("Huellaの準備が整っていません。", "error");
            return;
        }

        backupButton.disabled = true;
        if (restoreButton) restoreButton.disabled = true;
        setStatus("バックアップを作成中…");

        try {
            const localSnapshot = collectSendaLocalStorage();
            const entries = await window.SendaHuella.getAllEntries();
            const imageSize = entries.reduce((total, entry) => total + (entry.imageBlob?.size || 0), 0);
            if (imageSize >= 100 * 1024 * 1024 && !confirm(`写真だけで約${Math.round(imageSize / 1024 / 1024)}MBあります。空き容量を確認し、作成中はアプリを閉じないでください。続けますか？`)) { setStatus("バックアップを中止しました。"); return; }
            const files = [];
            const huellaIndex = [];
            let photoCount = 0;

            for (const entry of entries) {
                const record = {
                    id: entry.id,
                    entryType: entry.entryType || (entry.imageBlob ? "memory" : "diary"),
                    dateKey: entry.dateKey || "",
                    createdAt: entry.createdAt,
                    addedAt: entry.addedAt || null,
                    updatedAt: entry.updatedAt || null,
                    title: entry.title || "",
                    note: entry.note || "",
                    body: entry.body || "",
                    time: entry.time || "",
                    originalName: entry.fileName || "",
                    mimeType: entry.mimeType || entry.imageBlob?.type || ""
                };

                if (entry.imageBlob instanceof Blob) {
                    photoCount += 1;
                    const original = safeFileName(entry.fileName || "image.bin");
                    const extension = original.includes(".") ? original.split(".").pop() : "bin";
                    const fileName = `huella/images/${String(photoCount).padStart(4, "0")}-${entry.id}.${extension}`;
                    files.push({ name: fileName, data: entry.imageBlob });
                    record.fileName = fileName;
                }

                huellaIndex.push(record);
            }

            const manifest = {
                format: "senda-backup",
                version: 2,
                app: "Senda",
                createdAt: new Date().toISOString(),
                huellaEntryCount: huellaIndex.length,
                huellaPhotoCount: photoCount
            };

            files.unshift(
                { name: "manifest.json", data: textEncoder.encode(JSON.stringify(manifest, null, 2)) },
                { name: "local-storage.json", data: textEncoder.encode(JSON.stringify(localSnapshot, null, 2)) },
                { name: "huella/index.json", data: textEncoder.encode(JSON.stringify(huellaIndex, null, 2)) }
            );

            const bytesTotal = files.reduce((sum, f) => sum + (f.data instanceof Blob ? f.data.size : f.data.byteLength), 0);
            const blob = await createZip(files, done => setStatus(`バックアップ作成中… ${Math.min(100,Math.floor(100*done/Math.max(1,bytesTotal)))}%`));
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = `senda-backup-${new Date().toISOString().slice(0, 10)}.zip`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
            setStatus(`書き出しを開始しました。Huella ${huellaIndex.length}件（写真${photoCount}枚）。ファイルに保存されたことを確認してください。`, "success");
        } catch (error) {
            console.error(error);
            setStatus("バックアップを作成できませんでした。", "error");
        } finally {
            backupButton.disabled = false;
            if (restoreButton) restoreButton.disabled = false;
        }
    }

    async function restoreBackup(file) {
        if (!file || window.sendaRestoreInProgress) return;
        if (!confirm("現在のSendaデータをバックアップ内容で置き換えます。続けますか？")) {
            restoreInput.value = "";
            return;
        }

        window.sendaRestoreInProgress = true;
        let committed = false;
        restoreButton.disabled = true;
        if (backupButton) backupButton.disabled = true;
        setStatus("バックアップを確認中…");

        try {
            const files = await parseZip(file, done => setStatus(`バックアップ確認中… ${Math.min(100,Math.floor(100*done/Math.max(1,file.size)))}%`));
            const manifestBytes = files.get("manifest.json");
            const localBytes = files.get("local-storage.json");
            const indexBytes = files.get("huella/index.json");
            if (!manifestBytes || !localBytes || !indexBytes) throw new Error("必要なファイルがありません。");

            const manifest = JSON.parse(await manifestBytes.text());
            if (manifest?.format !== "senda-backup" || ![1,2].includes(manifest.version)) throw new Error("対応しているSendaのバックアップではありません。");

            const localValues = JSON.parse(await localBytes.text());
            const huellaIndex = JSON.parse(await indexBytes.text());
            if (!localValues || typeof localValues !== "object" || Array.isArray(localValues) ||
                Object.values(localValues).some(value => typeof value !== "string") || !Array.isArray(huellaIndex))
                throw new Error("バックアップの記録形式が正しくありません。");
            if (manifest.huellaEntryCount != null && manifest.huellaEntryCount !== huellaIndex.length)
                throw new Error("Huellaの記録件数が一致しません。");
            const restoredEntries = [], ids = new Set(), imagePaths = new Set();
            let photoCount = 0;

            for (const entry of huellaIndex) {
                if (!entry || typeof entry.id !== "string" || !entry.id.trim() || ids.has(entry.id) || !validDateKey(entry.dateKey) ||
                    (entry.entryType != null && !["memory","diary","plan"].includes(entry.entryType)) ||
                    ["title","note","body","time","originalName","mimeType","fileName"].some(k => entry[k] != null && typeof entry[k] !== "string") ||
                    (entry.entryType === "memory" && !entry.fileName) || (entry.entryType && entry.entryType !== "memory" && entry.fileName))
                    throw new Error("Huellaの記録に不正な項目があります。");
                ids.add(entry.id);
                const restored = {
                    id: entry.id,
                    entryType: entry.entryType || (entry.fileName ? "memory" : "diary"),
                    dateKey: entry.dateKey || "",
                    createdAt: Number(entry.createdAt) || Date.now(),
                    addedAt: entry.addedAt ? Number(entry.addedAt) : null,
                    updatedAt: entry.updatedAt ? Number(entry.updatedAt) : null,
                    title: entry.title || "",
                    note: entry.note || "",
                    body: entry.body || "",
                    time: entry.time || "",
                    fileName: entry.originalName || "",
                    mimeType: entry.mimeType || ""
                };

                if (entry.fileName) {
                    const imageBytes = files.get(entry.fileName);
                    if (!/^huella\/images\/[^/]+$/.test(entry.fileName) || imagePaths.has(entry.fileName) || !imageBytes?.size)
                        throw new Error(`Huella画像が正しくありません: ${entry.fileName}`);
                    imagePaths.add(entry.fileName);
                    restored.imageBlob = imageBytes.slice(0, imageBytes.size, entry.mimeType || "application/octet-stream");
                    restored.fileName = entry.originalName || entry.fileName.split("/").pop();
                    photoCount += 1;
                }
                restoredEntries.push(restored);
            }

            if (manifest.huellaPhotoCount != null && manifest.huellaPhotoCount !== photoCount)
                throw new Error("Huellaの写真件数が一致しません。");
            const previousValues = collectSendaLocalStorage();
            await window.SendaHuella.importEntries(restoredEntries, {
                replace: true,
                beforeCommit: () => replaceSendaLocalStorage(localValues),
                onRollback: () => replaceSendaLocalStorage(previousValues)
            });
            committed = true;
            setStatus(`復元完了。Huella ${restoredEntries.length}件（写真${photoCount}枚）を戻しました。再読み込みします。`, "success");
            window.location.reload();
        } catch (error) {
            console.error(error);
            setStatus(`復元できませんでした。${error.message || "ファイルを確認してください。"}`, "error");
        } finally {
            if (!committed) {
                window.sendaRestoreInProgress = false;
                restoreButton.disabled = false;
                if (backupButton) backupButton.disabled = false;
                restoreInput.value = "";
            }
        }
    }

    // Prevent other controls from modifying the data while restoration is in flight.
    for (const eventName of ["click", "keydown", "submit", "input", "change"]) {
        document.addEventListener(eventName, event => {
            if (!window.sendaRestoreInProgress) return;
            event.preventDefault(); event.stopImmediatePropagation();
        }, true);
    }
    backupButton?.addEventListener("click", exportBackup);
    restoreButton?.addEventListener("click", () => restoreInput?.click());
    restoreInput?.addEventListener("change", event => restoreBackup(event.target.files?.[0]));
})();
