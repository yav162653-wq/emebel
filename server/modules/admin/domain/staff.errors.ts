export class LastActiveAdminError extends Error {
  constructor() {
    super("At least one active admin account must remain");
    this.name = "LastActiveAdminError";
  }
}
