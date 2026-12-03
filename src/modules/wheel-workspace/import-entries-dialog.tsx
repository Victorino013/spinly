"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Upload,
  X,
} from "lucide-react";
import {
  buildImportedEntries,
  getColumnLetter,
  parseImportFile,
  type ParsedImportSource,
} from "@/lib/fileImporter";
import { pickSegmentColor, useWheelStore } from "@/modules/wheel-store";

type ImportMode = "replace" | "append";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ImportEntriesDialog() {
  const isOpen = useWheelStore((s) => s.isImportOpen);
  if (!isOpen) return null;
  return <ImportEntriesModalBody />;
}

function ImportEntriesModalBody() {
  const existingCount = useWheelStore((s) => s.entries.length);
  const closeImport = useWheelStore((s) => s.closeImport);
  const importEntries = useWheelStore((s) => s.importEntries);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadedFileMeta, setLoadedFileMeta] = useState<{
    name: string;
    size: number;
  } | null>(null);
  const [source, setSource] = useState<ParsedImportSource | null>(null);

  // Mapping configuration state
  const [sheetIndex, setSheetIndex] = useState(0);
  const [nameColumnIndex, setNameColumnIndex] = useState(0);
  const [secondaryNameColumnIndex, setSecondaryNameColumnIndex] = useState<
    number | null
  >(null);
  const [weightColumnIndex, setWeightColumnIndex] = useState<number | null>(
    null,
  );
  const [hasHeader, setHasHeader] = useState(true);
  const [deduplicate, setDeduplicate] = useState(false);
  const [importMode, setImportMode] = useState<ImportMode>("replace");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeImport();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeImport]);

  const applySheetDefaults = (
    tabularSource: Extract<ParsedImportSource, { kind: "tabular" }>,
    idx: number,
  ) => {
    const targetSheet = tabularSource.sheets[idx];
    if (!targetSheet) return;
    setSheetIndex(idx);
    setHasHeader(targetSheet.inferredHasHeader);
    setNameColumnIndex(targetSheet.inferredNameCol);
    setSecondaryNameColumnIndex(targetSheet.inferredSecondaryNameCol);
    setWeightColumnIndex(targetSheet.inferredWeightCol);
  };

  const handleProcessFile = async (file: File) => {
    setIsParsing(true);
    setErrorMsg(null);

    const result = await parseImportFile(file);
    setIsParsing(false);

    if (!result.ok) {
      setSource(null);
      setLoadedFileMeta({ name: file.name, size: file.size });
      setErrorMsg(result.error);
      return;
    }

    setLoadedFileMeta({ name: file.name, size: file.size });
    setSource(result.source);

    if (result.source.kind === "tabular") {
      applySheetDefaults(result.source, 0);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      void handleProcessFile(droppedFile);
    }
  };

  const currentSheet =
    source?.kind === "tabular" ? (source.sheets[sheetIndex] ?? null) : null;

  const preview = useMemo(() => {
    if (!source) {
      return { entries: [], duplicatesRemoved: 0, emptySkipped: 0 };
    }
    return buildImportedEntries(source, {
      sheetIndex,
      nameColumnIndex,
      secondaryNameColumnIndex,
      weightColumnIndex,
      hasHeader,
      deduplicate,
    });
  }, [
    source,
    sheetIndex,
    nameColumnIndex,
    secondaryNameColumnIndex,
    weightColumnIndex,
    hasHeader,
    deduplicate,
  ]);

  const previewSample = preview.entries.slice(0, 8);
  const colorStartOffset = importMode === "append" ? existingCount : 0;

  const handleConfirmImport = () => {
    if (preview.entries.length === 0) return;
    importEntries(preview.entries, importMode);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeImport();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-dialog-title"
        data-testid="import-modal"
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#292D3B] bg-[#12151C] text-[#F4F4F6] shadow-2xl"
      >
        {/* Encabezado */}
        <div className="flex items-center justify-between border-b border-[#202430] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-4 w-4 text-[#B4B8C5]" />
            <h2
              id="import-dialog-title"
              className="font-display text-lg font-semibold tracking-tight text-[#F4F4F6]"
            >
              Importar opciones desde archivo
            </h2>
          </div>
          <button
            type="button"
            onClick={closeImport}
            aria-label="Cerrar ventana de importación"
            className="rounded-lg p-1.5 text-[#8E93A4] transition-colors hover:bg-[#1E222E] hover:text-[#F4F4F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cuerpo desplazable */}
        <div className="studio-scroll flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <input
            ref={fileInputRef}
            type="file"
            data-testid="import-file-input"
            accept=".xlsx,.xls,.ods,.csv,.tsv,.txt,.md,.json,text/*"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) {
                void handleProcessFile(selected);
              }
              e.target.value = "";
            }}
            className="hidden"
          />

          {/* Zona Drag & Drop */}
          <div
            data-testid="import-dropzone"
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!isDragging) setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(false);
            }}
            onDrop={handleDrop}
            className={`cursor-pointer rounded-xl border border-dashed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] ${
              isDragging
                ? "border-[#F4F4F6] bg-[#1C2130]"
                : source
                  ? "border-[#2B3040] bg-[#161922] p-3.5 hover:border-[#3A4055]"
                  : "border-[#2C3142] bg-[#151821] px-6 py-8 hover:border-[#3E455C] hover:bg-[#181C27]"
            }`}
          >
            {!source ? (
              <div className="flex flex-col items-center text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#2A2F3F] bg-[#1B1F2B] text-[#D5D8E2]">
                  <Upload className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-medium text-[#F4F4F6]">
                  {isParsing
                    ? "Procesando archivo…"
                    : "Haz clic o arrastra un archivo aquí"}
                </p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#8E93A4]">
                  Compatible con Excel (.xlsx, .xls, .ods), CSV, TSV, listas de texto (.txt, .md) y arreglos JSON.
                </p>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#2B3040] bg-[#1E222F] text-[#D5D8E2]">
                    {source.kind === "tabular" ? (
                      <FileSpreadsheet className="h-4 w-4" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#F4F4F6]">
                      {loadedFileMeta?.name ?? source.fileName}
                    </p>
                    <p className="text-xs text-[#8E93A4]">
                      Formato {source.formatLabel}
                      {loadedFileMeta
                        ? ` (${formatFileSize(loadedFileMeta.size)})`
                        : ""}
                    </p>
                  </div>
                </div>

                <span className="shrink-0 rounded-lg border border-[#2B3040] bg-[#1D212D] px-2.5 py-1.5 text-xs font-medium text-[#D5D8E2] hover:bg-[#262B3A]">
                  Cambiar archivo
                </span>
              </div>
            )}
          </div>

          {/* Mensaje de error claro */}
          {errorMsg && (
            <div
              role="alert"
              data-testid="import-error"
              className="flex items-start gap-3 rounded-xl border border-[#5C2330] bg-[#221318] p-4 text-sm text-[#FDA4AF]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FB7185]" />
              <div>
                <p className="font-medium text-[#FFE4E6]">
                  No se pudo importar {loadedFileMeta?.name ?? "el archivo"}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#FDA4AF]">
                  {errorMsg}
                </p>
              </div>
            </div>
          )}

          {/* Paso de configuración y vista previa */}
          {source && (
            <div className="space-y-4">
              {/* Controles de mapeo para hojas de cálculo y tablas */}
              {source.kind === "tabular" && currentSheet && (
                <div className="space-y-3.5 rounded-xl border border-[#222633] bg-[#151821] p-4">
                  {/* Selector de hoja si el libro tiene varias */}
                  {source.sheets.length > 1 && (
                    <div>
                      <label
                        htmlFor="import-sheet-select"
                        className="mb-1.5 block text-xs font-medium text-[#B4B8C5]"
                      >
                        Hoja del documento
                      </label>
                      <select
                        id="import-sheet-select"
                        data-testid="import-sheet-select"
                        value={sheetIndex}
                        onChange={(e) => {
                          const nextIdx = Number.parseInt(e.target.value, 10) || 0;
                          applySheetDefaults(source, nextIdx);
                        }}
                        className="w-full rounded-lg border border-[#282C3A] bg-[#10131A] px-3 py-2 text-sm text-[#F4F4F6] focus:border-[#4A5068] focus:outline-none"
                      >
                        {source.sheets.map((sh, idx) => (
                          <option key={sh.name} value={idx}>
                            {sh.name} ({sh.rows.length} filas)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Selectores de columnas cuando hay múltiples columnas */}
                  {currentSheet.columnCount > 1 && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="import-name-col-select"
                            className="mb-1.5 block text-xs font-medium text-[#B4B8C5]"
                          >
                            Columna de nombres
                          </label>
                          <select
                            id="import-name-col-select"
                            data-testid="import-name-col-select"
                            value={nameColumnIndex}
                            onChange={(e) => {
                              const nextCol =
                                Number.parseInt(e.target.value, 10) || 0;
                              setNameColumnIndex(nextCol);
                              if (secondaryNameColumnIndex === nextCol) {
                                setSecondaryNameColumnIndex(null);
                              }
                              if (weightColumnIndex === nextCol) {
                                setWeightColumnIndex(null);
                              }
                            }}
                            className="w-full rounded-lg border border-[#282C3A] bg-[#10131A] px-3 py-2 text-sm text-[#F4F4F6] focus:border-[#4A5068] focus:outline-none"
                          >
                            {Array.from({
                              length: currentSheet.columnCount,
                            }).map((_, colIdx) => {
                              const sampleLabel =
                                currentSheet.rows[0]?.[colIdx]?.slice(0, 22) ||
                                "Sin título";
                              const isPopulated =
                                currentSheet.populatedColumns.includes(colIdx);
                              return (
                                <option key={colIdx} value={colIdx}>
                                  Columna {getColumnLetter(colIdx)} (
                                  {sampleLabel}
                                  {!isPopulated ? " - vacía" : ""})
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="import-lastname-col-select"
                            className="mb-1.5 block text-xs font-medium text-[#B4B8C5]"
                          >
                            Combinar con apellido (opcional)
                          </label>
                          <select
                            id="import-lastname-col-select"
                            data-testid="import-lastname-col-select"
                            value={
                              secondaryNameColumnIndex === null
                                ? ""
                                : String(secondaryNameColumnIndex)
                            }
                            onChange={(e) => {
                              const raw = e.target.value;
                              const nextVal =
                                raw === "" ? null : Number.parseInt(raw, 10);
                              setSecondaryNameColumnIndex(nextVal);
                              if (
                                nextVal !== null &&
                                weightColumnIndex === nextVal
                              ) {
                                setWeightColumnIndex(null);
                              }
                            }}
                            className="w-full rounded-lg border border-[#282C3A] bg-[#10131A] px-3 py-2 text-sm text-[#F4F4F6] focus:border-[#4A5068] focus:outline-none"
                          >
                            <option value="">Ninguna (usar 1 columna)</option>
                            {Array.from({
                              length: currentSheet.columnCount,
                            }).map((_, colIdx) => {
                              if (colIdx === nameColumnIndex) return null;
                              const isPopulated =
                                currentSheet.populatedColumns.includes(colIdx);
                              if (!isPopulated) return null;
                              const sampleLabel =
                                currentSheet.rows[0]?.[colIdx]?.slice(0, 22) ||
                                "Datos";
                              return (
                                <option key={colIdx} value={colIdx}>
                                  Columna {getColumnLetter(colIdx)} (
                                  {sampleLabel})
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="import-weight-col-select"
                          className="mb-1.5 block text-xs font-medium text-[#B4B8C5]"
                        >
                          Columna de peso (Weight)
                        </label>
                        <select
                          id="import-weight-col-select"
                          data-testid="import-weight-col-select"
                          value={
                            weightColumnIndex === null
                              ? ""
                              : String(weightColumnIndex)
                          }
                          onChange={(e) => {
                            const raw = e.target.value;
                            setWeightColumnIndex(
                              raw === "" ? null : Number.parseInt(raw, 10),
                            );
                          }}
                          className="w-full rounded-lg border border-[#282C3A] bg-[#10131A] px-3 py-2 text-sm text-[#F4F4F6] focus:border-[#4A5068] focus:outline-none"
                        >
                          <option value="">Ninguna / Peso igual</option>
                          {Array.from({ length: currentSheet.columnCount }).map(
                            (_, colIdx) => {
                              if (
                                colIdx === nameColumnIndex ||
                                colIdx === secondaryNameColumnIndex
                              ) {
                                return null;
                              }
                              const isPopulated =
                                currentSheet.populatedColumns.includes(colIdx);
                              if (!isPopulated) return null;
                              const sampleLabel =
                                currentSheet.rows[0]?.[colIdx]?.slice(0, 22) ||
                                "Datos";
                              const isNumeric =
                                currentSheet.numericColumns.includes(colIdx);
                              return (
                                <option key={colIdx} value={colIdx}>
                                  Columna {getColumnLetter(colIdx)} (
                                  {sampleLabel}
                                  {isNumeric ? " - numérica" : ""})
                                </option>
                              );
                            },
                          )}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Checkbox de primera fila encabezado */}
                  <label className="inline-flex cursor-pointer items-center gap-2.5 pt-0.5 text-sm text-[#E2E5EE]">
                    <input
                      type="checkbox"
                      data-testid="import-has-header-checkbox"
                      checked={hasHeader}
                      onChange={(e) => setHasHeader(e.target.checked)}
                      className="h-4 w-4 rounded border-[#343949] bg-[#10131A] accent-[#F4F4F6]"
                    />
                    <span>La primera fila es encabezado</span>
                  </label>
                </div>
              )}

              {/* Opciones generales: Duplicados y Modo de importación */}
              <div className="space-y-3.5 rounded-xl border border-[#222633] bg-[#151821] p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-[#E2E5EE]">
                    <input
                      type="checkbox"
                      data-testid="import-deduplicate-checkbox"
                      checked={deduplicate}
                      onChange={(e) => setDeduplicate(e.target.checked)}
                      className="h-4 w-4 rounded border-[#343949] bg-[#10131A] accent-[#F4F4F6]"
                    />
                    <span>Eliminar duplicados</span>
                  </label>

                  {deduplicate && preview.duplicatesRemoved > 0 && (
                    <span className="text-xs text-[#9498A6] tabular-nums">
                      {preview.duplicatesRemoved}{" "}
                      {preview.duplicatesRemoved === 1
                        ? "duplicado omitido"
                        : "duplicados omitidos"}
                    </span>
                  )}
                </div>

                <div className="pt-1">
                  <span className="mb-1.5 block text-xs font-medium text-[#B4B8C5]">
                    Destino de las opciones
                  </span>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      data-testid="import-mode-replace"
                      onClick={() => setImportMode("replace")}
                      className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        importMode === "replace"
                          ? "border-[#F4F4F6] bg-[#202534] text-[#F4F4F6]"
                          : "border-[#262A38] bg-[#10131A] text-[#9498A6] hover:text-[#D5D8E2]"
                      }`}
                    >
                      Reemplazar lista actual
                    </button>

                    <button
                      type="button"
                      data-testid="import-mode-append"
                      onClick={() => setImportMode("append")}
                      className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        importMode === "append"
                          ? "border-[#F4F4F6] bg-[#202534] text-[#F4F4F6]"
                          : "border-[#262A38] bg-[#10131A] text-[#9498A6] hover:text-[#D5D8E2]"
                      }`}
                    >
                      Agregar a la lista actual
                    </button>
                  </div>
                </div>
              </div>

              {/* Vista previa en vivo */}
              <div className="rounded-xl border border-[#222633] bg-[#151821] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span
                    data-testid="import-preview-count"
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#F4F4F6] tabular-nums"
                  >
                    <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                    {preview.entries.length === 1
                      ? "Se importará 1 opción"
                      : `Se importarán ${preview.entries.length} opciones`}
                  </span>
                  {preview.entries.length > previewSample.length && (
                    <span className="text-xs text-[#8E93A4]">
                      Mostrando primeras {previewSample.length}
                    </span>
                  )}
                </div>

                {previewSample.length === 0 ? (
                  <p className="mt-3 text-xs text-[#8E93A4]">
                    No quedan entradas válidas con la configuración seleccionada. Prueba desmarcando la fila de encabezado o eligiendo otra columna.
                  </p>
                ) : (
                  <ul
                    data-testid="import-preview-list"
                    className="mt-3 divide-y divide-[#1F2330] rounded-lg border border-[#202432] bg-[#0F1218]"
                  >
                    {previewSample.map((item, idx) => (
                      <li
                        key={`${item.text}-${idx}`}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/20"
                            style={{
                              backgroundColor: pickSegmentColor(
                                colorStartOffset + idx,
                              ),
                            }}
                          />
                          <span className="truncate text-[#E2E5EE]">
                            {item.text}
                          </span>
                        </div>
                        <span className="shrink-0 rounded bg-[#181C26] px-2 py-0.5 text-[11px] font-medium text-[#9498A6] tabular-nums">
                          Peso {item.weight}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Pie del modal */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#202430] bg-[#0E1016] px-6 py-4">
          <button
            type="button"
            data-testid="cancel-import-button"
            onClick={closeImport}
            className="rounded-xl border border-[#292E3D] bg-[#171A24] px-4 py-2.5 text-sm font-medium text-[#D5D8E2] transition-colors hover:bg-[#212533] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6]"
          >
            Cancelar
          </button>
          <button
            type="button"
            data-testid="confirm-import-button"
            disabled={!source || preview.entries.length === 0}
            onClick={handleConfirmImport}
            className="rounded-xl bg-[#F4F4F6] px-5 py-2.5 text-sm font-semibold text-[#09090B] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:bg-[#232631] disabled:text-[#7E8394]"
          >
            {preview.entries.length > 0
              ? `Importar ${preview.entries.length} ${
                  preview.entries.length === 1 ? "opción" : "opciones"
                }`
              : "Importar"}
          </button>
        </div>
      </div>
    </div>
  );
}
