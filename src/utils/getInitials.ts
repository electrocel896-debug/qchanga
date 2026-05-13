export const getInitials = (value?: string) => {
  const clean = String(value || "").trim();

  if (!clean) {
    return "?";
  }

  return clean
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
};
