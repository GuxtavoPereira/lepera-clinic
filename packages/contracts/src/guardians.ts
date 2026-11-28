export const guardianLinkStatuses = ["ACTIVE", "REVOKED"] as const;
export type GuardianLinkStatus = (typeof guardianLinkStatuses)[number];

export const guardianLinkStatusLabels: Record<GuardianLinkStatus, string> = {
  ACTIVE: "Ativo",
  REVOKED: "Revogado",
};

export const guardianRelationshipSuggestions = [
  "Mãe",
  "Pai",
  "Avó",
  "Avô",
  "Avó / Avô",
  "Tia",
  "Tio",
  "Irmã",
  "Irmão",
  "Madrasta",
  "Padrasto",
  "Tutor(a) legal",
  "Curador(a)",
  "Outro responsável legal",
] as const;
