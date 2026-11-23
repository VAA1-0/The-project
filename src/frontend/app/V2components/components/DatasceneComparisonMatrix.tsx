"use client";

import { ReactNode, useState } from "react";

export type DatasceneComparisonColumn = {
  id: string;
  label: string;
  title?: string;
  actions?: ReactNode;
};

export type DatasceneComparisonField = {
  id: string;
  label: string;
};

/**
 * Global Datascene comparison grammar, derived from the Quant/POS matrices:
 * analytical fields are rows, videos are columns, row visibility is local,
 * horizontal comparison is stable, and consumers supply source-linked cells.
 */
export function DatasceneComparisonMatrix({
  columns,
  fields,
  renderCell,
  availableColumns = [],
  onAddColumn,
  onRemoveColumn,
  emptyMessage = "Add at least one video to start comparison.",
  testId,
}: {
  columns: DatasceneComparisonColumn[];
  fields: DatasceneComparisonField[];
  renderCell: (field: DatasceneComparisonField, column: DatasceneComparisonColumn) => ReactNode;
  availableColumns?: DatasceneComparisonColumn[];
  onAddColumn?: (id: string) => void;
  onRemoveColumn?: (id: string) => void;
  emptyMessage?: string;
  testId?: string;
}) {
  const [collapsedFields, setCollapsedFields] = useState<string[]>([]);
  const [showControls, setShowControls] = useState(false);
  const [showVideos, setShowVideos] = useState(false);
  const toggle = (id: string) => setCollapsedFields((current) =>
    current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
  );

  if (!columns.length) return <div className="mt-2 text-sm text-slate-400">{emptyMessage}</div>;

  return <div data-vaa1-comparison-matrix={testId || "global"}>
    <div className="mb-2 flex justify-end gap-2">
      <div className="relative">
        <button type="button" onClick={() => { setShowVideos((value) => !value); setShowControls(false); }} className="rounded-full border border-slate-800/70 px-2 py-0.5 text-[10px] text-slate-500 hover:border-slate-600 hover:text-slate-300">Videos</button>
        {showVideos ? <div className="absolute right-0 z-20 mt-2 w-80 rounded-lg border border-slate-800 bg-[#141414] p-2 shadow-xl"><div className="text-[10px] uppercase tracking-[0.14em] text-slate-500">Included analyses</div><div className="mt-2 space-y-1">{columns.map((column) => <div key={column.id} className="flex items-center justify-between gap-2 border-b border-slate-900/70 px-2 py-1"><span className="truncate text-[11px] text-slate-300">{column.label}</span>{onRemoveColumn ? <button type="button" onClick={() => onRemoveColumn(column.id)} className="text-[10px] text-slate-500 hover:text-slate-200">remove</button> : null}</div>)}</div>{availableColumns.length ? <><div className="mt-3 text-[10px] uppercase tracking-[0.14em] text-slate-500">Bring video into matrix</div><div className="mt-2 max-h-48 space-y-1 overflow-y-auto">{availableColumns.map((column) => <div key={column.id} className="flex items-center justify-between gap-2 px-2 py-1"><span className="truncate text-[11px] text-slate-400">{column.label}</span><button type="button" onClick={() => onAddColumn?.(column.id)} className="text-[10px] text-slate-500 hover:text-slate-100">add</button></div>)}</div></> : null}</div> : null}
      </div>
      <div className="relative">
        <button type="button" onClick={() => { setShowControls((value) => !value); setShowVideos(false); }} className="rounded-full border border-slate-800/70 px-2 py-0.5 text-[10px] text-slate-500 hover:border-slate-600 hover:text-slate-300">Controls</button>
        {showControls ? <div className="absolute right-0 z-20 mt-2 w-64 rounded-lg border border-slate-800 bg-[#141414] p-2 shadow-xl"><div className="text-[10px] uppercase tracking-[0.14em] text-slate-500">Row view</div><div className="mt-2 space-y-1">{fields.map((field) => <button key={field.id} type="button" onClick={() => toggle(field.id)} className="block w-full border-b border-slate-900/70 px-2 py-1 text-left text-[11px] text-slate-300 last:border-b-0">{collapsedFields.includes(field.id) ? `Show ${field.label}` : `Hide ${field.label}`}</button>)}</div><div className="mt-2 flex gap-2 border-t border-slate-800 pt-2"><button type="button" onClick={() => setCollapsedFields([])} className="text-[10px] text-slate-500 hover:text-slate-200">expand all</button><button type="button" onClick={() => setCollapsedFields(fields.map((field) => field.id))} className="text-[10px] text-slate-500 hover:text-slate-200">collapse all</button></div></div> : null}
      </div>
    </div>
    <div className="overflow-x-auto">
      <div className="grid min-w-[760px] gap-2" style={{ gridTemplateColumns: `150px repeat(${columns.length}, minmax(220px, 1fr))` }}>
        <div className="sticky left-0 z-10 rounded bg-[#141414] px-2 py-2 text-[10px] uppercase tracking-[0.14em] text-slate-600">Fields</div>
        {columns.map((column) => <div key={`header-${column.id}`} className="border-b border-slate-900/70 px-2 py-1.5" title={column.title || column.label}><div className="max-w-[220px] truncate text-[11px] text-slate-300">{column.label}</div>{column.actions ? <div className="mt-1 flex flex-wrap gap-2 text-[9px] text-slate-600">{column.actions}</div> : null}</div>)}
        {fields.map((field) => {
          const collapsed = collapsedFields.includes(field.id);
          return <div key={field.id} className="contents"><div className="sticky left-0 z-10 bg-[#141414] px-2 py-1.5"><button type="button" onClick={() => toggle(field.id)} className="flex w-full items-center justify-between border-b border-slate-900/70 pb-1 text-left text-[10px] uppercase tracking-[0.12em] text-slate-500 hover:text-slate-200"><span>{field.label}</span><span>{collapsed ? ">" : "v"}</span></button></div>{collapsed ? <div className="h-1 border-b border-slate-900/50" style={{ gridColumn: `span ${columns.length}` }} /> : columns.map((column) => <div key={`${column.id}-${field.id}`} className="border-b border-slate-900/60 p-1">{renderCell(field, column)}</div>)}</div>;
        })}
      </div>
    </div>
  </div>;
}
