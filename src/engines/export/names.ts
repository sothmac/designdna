/** Safe to import from client components (no Node dependencies). */
export const EXPORT_FILE_NAMES = [
  "DESIGN.md", "DESIGN.compact.md", "DESIGN.complete.md", "design-tokens.json", "variables.css", "tailwind.css", "components.md", "component-recipes.md", "component-recipes.json",
  "composition.json", "blueprint.md", "typography.md", "motion.md", "responsive.md", "analysis.json", "ai-instructions.md",
] as const;
/** Binary export rendered on demand (Chromium screenshot of the local reference sheet). */
export const REFERENCE_PNG = "design-reference.png";
export const PROFILE_FILES = { compact: "DESIGN.compact.md", standard: "DESIGN.md", complete: "DESIGN.complete.md" } as const;
