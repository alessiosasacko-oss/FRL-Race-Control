"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";

type Driver = { id: number; name: string; active: boolean };
type Option = { value: string; name: string; note: string | null };

/** Accents, case and extra spaces do not matter when searching. */
export function searchKey(value: string): string {
  return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Search field instead of a long dropdown: type a few letters, pick the app driver.
 * Sends the chosen id as hidden field "driverId" ("" = no app driver).
 */
export default function DriverPicker({ drivers, users = [], value, onChange, label }: { drivers: Driver[]; users?: { id: number; name: string }[]; value: string; onChange: (value: string) => void; label: string }) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  // App drivers, plus registered users without a driver profile (no league, e.g. former drivers).
  const options = useMemo<Array<Option & { key: string }>>(
    () => [
      ...drivers.map((driver) => ({ value: String(driver.id), name: driver.name, note: driver.active ? null : "inaktiv", key: searchKey(driver.name) })),
      ...users.map((user) => ({ value: `u:${user.id}`, name: user.name, note: "ohne Liga – Profil wird angelegt", key: searchKey(user.name) })),
    ],
    [drivers, users],
  );
  const selected = options.find((option) => option.value === value) ?? null;

  const matches = useMemo(() => {
    const key = searchKey(query);
    if (!key) return options.slice(0, 8);
    const list: typeof options = [];
    for (const option of options) {
      if (option.key.includes(key)) list.push(option);
      if (list.length === 8) break;
    }
    return list;
  }, [options, query]);

  function choose(option: Option | null) {
    onChange(option ? option.value : "");
    setQuery("");
    setOpen(false);
  }

  return (
    <div className="relative min-w-0">
      <input type="hidden" name="driverId" value={value} />
      <div className="relative">
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          ref={input}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label={label}
          value={open ? query : selected ? `${selected.name}${selected.note ? ` (${selected.note})` : ""}` : ""}
          placeholder={selected ? selected.name : "App-Fahrer suchen …"}
          onFocus={() => {
            setOpen(true);
            setQuery("");
            setActive(0);
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((index) => Math.min(index + 1, matches.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (open && matches[active]) choose(matches[active]);
            } else if (event.key === "Escape") {
              setOpen(false);
              input.current?.blur();
            }
          }}
          className="form-control min-h-11 w-full pl-9 pr-11 normal-case tracking-normal"
        />
        {selected ? (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(null)}
            aria-label="Verknüpfung entfernen (kein App-Fahrer)"
            title="Kein App-Fahrer"
            className="absolute right-0 top-0 grid size-11 place-items-center rounded-lg text-slate-400 hover:text-white"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>
      {open ? (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-1 shadow-xl">
          {matches.length ? (
            matches.map((option, index) => (
              <li key={option.value} role="option" aria-selected={index === active}>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                  className={`flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm ${index === active ? "bg-blue-500/20 text-white" : "text-slate-200 hover:bg-white/5"}`}
                >
                  <span className="min-w-0 truncate">{option.name}{option.note ? <span className="text-slate-500"> ({option.note})</span> : null}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-3 text-sm text-slate-400">Kein App-Fahrer gefunden.</li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
