// OLR: the /admin/log CSV under /api (the OLR build only forwards /api/* to the iMac). Same handler: lihat_log_audit +
// ekspor_csv (else 404), audited as audit.export.
export { GET } from "@/app/(app)/admin/log/export/route";
