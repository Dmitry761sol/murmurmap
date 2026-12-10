import type { Icon as IconsaxIcon } from "iconsax-react";

// Iconsax (iconsax-react), the decided icon set. It sets size, colour and variant through defaultProps, which
// React 19 ignores, so they are always passed here. Pick the variant per site (Linear, Bold, Bulk, Broken, TwoTone,
// Outline). Decorative by default; pass `label` when the icon is the only content of a button.
//   <Icon as={Wallet} size={20} variant="Bold" />

export function Icon({
  as: Glyph,
  size = 20,
  variant = "Linear",
  label,
  className,
}: {
  as: IconsaxIcon;
  size?: number;
  variant?: "Linear" | "Outline" | "TwoTone" | "Bulk" | "Broken" | "Bold";
  label?: string;
  className?: string;
}) {
  return <Glyph size={size} color="currentColor" variant={variant} className={className} focusable="false" aria-hidden={label ? undefined : true} aria-label={label} role={label ? "img" : undefined} />;
}
