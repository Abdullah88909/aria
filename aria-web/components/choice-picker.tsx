"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

type Props<T extends string | number> = {
  id?: string;
  appearance?: "charcoal"; // Carry the surface colour through the listbox portal.
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  placeholder?: string;
};

// Keyboard focus stays on the trigger while the highlighted option changes.
export function ChoicePicker<T extends string | number>({ id, label, value, options, onChange, disabled, placeholder, appearance }: Props<T>) {
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef({ text: "", at: 0 });
  const chosen = options.findIndex(option => option.value === value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState({ left: 0, top: 0, width: 0, maxHeight: 260 });
  const visible = open && !disabled && options.length > 0;

  function show() {
    setActive(Math.max(0, chosen));
    setOpen(true);
  }

  function choose(index: number) {
    if (options[index]) onChange(options[index].value);
    setOpen(false);
  }

  // Portal placement avoids clipping in cards and flips near the viewport edge.
  useLayoutEffect(() => {
    if (!visible || !trigger.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const height = Math.min(260, options.length * 42 + 12);
    const flip = below < height && above > below;
    const maxHeight = Math.min(height, flip ? above : below);
    setPosition({ left: rect.left, width: rect.width, top: flip ? rect.top - maxHeight - 5 : rect.bottom + 5, maxHeight });
  }, [visible, options.length]);

  // Keep keyboard choices in view without scrolling the surrounding document.
  useLayoutEffect(() => {
    const panel = list.current;
    const item = panel?.children[active] as HTMLElement | undefined;
    if (!panel || !item) return;
    if (item.offsetTop < panel.scrollTop) panel.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > panel.scrollTop + panel.clientHeight) panel.scrollTop = item.offsetTop + item.offsetHeight - panel.clientHeight;
  }, [visible, active, position]);

  useEffect(() => {
    if (!visible) return;
    const dismiss = (event: Event) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", close);
    };
  }, [visible]);

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const key = event.key;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (key === "Tab") { setOpen(false); return; }
    if (key === "Escape" && visible) { event.preventDefault(); setOpen(false); return; }
    if (key === " " || key === "Enter") {
      event.preventDefault();
      if (visible) choose(active); else show();
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) {
      event.preventDefault();
      setOpen(true);
      const from = visible ? active : chosen;
      const next = key === "Home" ? 0 : key === "End" ? options.length - 1 : from + (key === "ArrowDown" ? 1 : -1);
      setActive(Math.max(0, Math.min(next, options.length - 1)));
    } else if (key.length === 1) {
      const now = Date.now();
      const prefix = (now - search.current.at < 600 ? search.current.text : "") + key.toLowerCase();
      search.current = { text: prefix, at: now };
      const match = options.findIndex(option => option.label.toLowerCase().startsWith(prefix));
      if (match >= 0) { setOpen(true); setActive(match); }
    }
  }

  return <>
    <button id={id} ref={trigger} type="button" role="combobox" className="choice-trigger" data-appearance={appearance}
      aria-label={label} aria-haspopup="listbox" aria-controls={visible ? listId : undefined} aria-expanded={visible}
      aria-activedescendant={visible ? listId + active : undefined} disabled={disabled || !options.length}
      onClick={() => visible ? setOpen(false) : show()} onKeyDown={keyDown}>
      <span>{options[chosen]?.label ?? placeholder ?? "Choose an option"}</span><ChevronDown size={15} />
    </button>
    {visible && createPortal(
      <ul id={listId} ref={list} role="listbox" aria-label={label} className="choice-panel" data-appearance={appearance} style={position}>
        {options.map((option, i) => <li key={option.value} id={listId + i} role="option"
          aria-selected={i === chosen} data-active={i === active}
          onMouseMove={() => setActive(i)} onMouseDown={event => event.preventDefault()} onClick={() => choose(i)}>
          <span>{option.label}</span>{i === chosen && <Check size={15} />}
        </li>)}
      </ul>, document.body)}
  </>;
}
