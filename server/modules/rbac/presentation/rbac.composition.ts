import { rbacService } from "../rbac.composition";
import { createRbacRouter } from "./rbac.router";

export const rbacRouter = createRbacRouter(rbacService);
export default rbacRouter;
