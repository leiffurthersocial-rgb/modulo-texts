import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';

interface ButtonProps {
  children: ReactNode;
  label?: string;
  active?: boolean;
  disabled?: boolean;
  className?: string;
  onPress: () => void;
  expanded?: boolean;
}

/** A button that leaves the cursor, and the on-screen keyboard, where they are. */
export function BarButton({ children, label, active, disabled, className = '', onPress, expanded }: ButtonProps) {
  return (
    <button
      type="button"
      className={`bar-button ${className}`}
      aria-label={label}
      title={label}
      aria-pressed={active}
      aria-expanded={expanded}
      disabled={disabled}
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
    >
      {children}
    </button>
  );
}

interface MenuProps {
  button: ReactNode;
  label: string;
  className?: string;
  align?: 'left' | 'right';
  children: (close: () => void) => ReactNode;
}

export function Menu({ button, label, className, align = 'left', children }: MenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const keys = (event: KeyboardEvent) => {
      const items = [...(root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      if (event.key === 'Escape') {
        // Back to where the keyboard was: the button if it was in the menu, otherwise the text.
        if (at >= 0) root.current?.querySelector('button')?.focus();
        setOpen(false);
      }
      else if (event.key === 'ArrowDown') items[(at + 1) % items.length]?.focus();
      else if (event.key === 'ArrowUp') items[(at <= 0 ? items.length : at) - 1]?.focus();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keys, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', keys, true);
    };
  }, [open]);

  // Near the bottom of the window there is more room above.
  const [above, setAbove] = useState(false);
  useLayoutEffect(() => {
    if (!open) return setAbove(false);
    const box = menu.current!.getBoundingClientRect();
    const visible = window.visualViewport?.height ?? window.innerHeight;
    setAbove(box.bottom > visible && root.current!.getBoundingClientRect().top > box.height);
  }, [open]);

  return (
    <div className="menu-root" ref={root}>
      <BarButton label={label} className={className} expanded={open} onPress={() => setOpen(!open)}>
        {button}
      </BarButton>
      {open && (
        <div ref={menu} className={`menu menu-${align} ${above ? 'is-above' : ''}`} role="menu" id={id} aria-label={label}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

interface MenuItemProps {
  children: ReactNode;
  icon?: ReactNode;
  hint?: string;
  checked?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

export function MenuItem({ children, icon, hint, checked, disabled, onPress }: MenuItemProps) {
  return (
    <button
      type="button"
      className="menu-item"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      disabled={disabled}
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
    >
      {icon}
      <span>{children}</span>
      {hint && <kbd>{hint}</kbd>}
    </button>
  );
}

interface DialogProps {
  title: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}

export function Dialog({ title, className = '', onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressed = useRef<EventTarget | null>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (dialog.open) return;
    dialog.showModal();
    // The browser would focus the Close button.
    (dialog.querySelector<HTMLElement>('input[type=text]') ?? dialog).focus();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      tabIndex={-1}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Both halves of the click have to be outside, so that selecting text in a field and letting go outside doesn't close it.
      onPointerDown={(event) => (pressed.current = event.target)}
      onClick={(event) => {
        if (event.target === ref.current && pressed.current === ref.current) onClose();
      }}
    >
      <div className="dialog-body">
        <header>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="quiet" onClick={onClose}>{t('Close')}</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** A list with a search field, worked by keyboard or touch. */
export function Picker<T>({ items, placeholder, empty, onSearch, onPick, render, keyOf }: {
  items: T[];
  placeholder: string;
  empty: string;
  onSearch: (query: string) => void;
  onPick: (item: T) => void;
  render: (item: T) => ReactNode;
  keyOf: (item: T) => string;
}) {
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const current = Math.min(at, Math.max(0, items.length - 1));
  const id = useId();
  useEffect(() => {
    void list.current?.children[current]?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  return (
    <div className="picker">
      <input
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls={id}
        aria-activedescendant={items.length ? `${id}-${current}` : undefined}
        aria-label={placeholder}
        placeholder={placeholder}
        autoFocus
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(event) => {
          setAt(0);
          onSearch(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'ArrowDown') setAt(Math.min(current + 1, items.length - 1));
          else if (event.key === 'ArrowUp') setAt(Math.max(current - 1, 0));
          else if (event.key === 'Enter' && items[current]) onPick(items[current]);
          else return;
          event.preventDefault();
        }}
      />
      <div className="picker-list" role="listbox" id={id} ref={list}>
        {items.map((item, i) => (
          <div
            key={keyOf(item)}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === current}
            className="option"
            onClick={() => onPick(item)}
          >
            {render(item)}
          </div>
        ))}
        {items.length === 0 && <p className="picker-empty">{empty}</p>}
      </div>
    </div>
  );
}
