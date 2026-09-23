/**
 * Material Symbols (Outlined) glyph. The font is loaded in index.html.
 *   <Icon name="dashboard" />
 *   <Icon name="water" filled size={20} />
 */
export default function Icon({ name, filled = false, size, className = '', style, ...rest }) {
  return (
    <span
      aria-hidden="true"
      className={`material-symbols-outlined${filled ? ' is-filled' : ''} ${className}`}
      style={{ fontSize: size ? `${size}px` : undefined, ...style }}
      {...rest}
    >
      {name}
    </span>
  );
}
