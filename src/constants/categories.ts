export const JOB_CATEGORIES = [
  "limpieza",
  "jardineria",
  "pintura",
  "plomeria",
  "albanileria",
  "mudanzas",
  "cuidado_adultos",
  "cuidado_ninos",
  "tareas_generales",
  "mandados",
  "otros",
] as const;

export type JobCategoryValue = (typeof JOB_CATEGORIES)[number];

export const JOB_CATEGORY_LABELS: Record<JobCategoryValue, string> = {
  limpieza: "Limpieza",
  jardineria: "Jardinería",
  pintura: "Pintura",
  plomeria: "Plomeria",
  albanileria: "Albañilería",
  mudanzas: "Mudanzas",
  cuidado_adultos: "Cuidado de adultos",
  cuidado_ninos: "Cuidado de niños",
  tareas_generales: "Tareas generales",
  mandados: "Mandados",
  otros: "Otros",
};

export const JOB_CATEGORY_OPTIONS = JOB_CATEGORIES.map((value) => ({
  value,
  label: JOB_CATEGORY_LABELS[value],
}));

const LEGACY_CATEGORY_VALUES: Record<string, JobCategoryValue> = {
  limpieza: "limpieza",
  jardineria: "jardineria",
  jardinería: "jardineria",
  pintura: "pintura",
  plomeria: "plomeria",
  plomería: "plomeria",
  albanileria: "albanileria",
  albañileria: "albanileria",
  albañilería: "albanileria",
  mudanzas: "mudanzas",
  "cuidado de adultos": "cuidado_adultos",
  "cuidado de ninos": "cuidado_ninos",
  "cuidado de niños": "cuidado_ninos",
  "tareas generales": "tareas_generales",
  mandados: "mandados",
  otros: "otros",
};

export const normalizeJobCategory = (category?: string | null): JobCategoryValue => {
  if (!category) {
    return "otros";
  }

  const normalizedCategory = category.trim().toLowerCase();
  return LEGACY_CATEGORY_VALUES[normalizedCategory] ?? "otros";
};

export const getCategoryLabel = (category?: string | null) =>
  JOB_CATEGORY_LABELS[normalizeJobCategory(category)];
