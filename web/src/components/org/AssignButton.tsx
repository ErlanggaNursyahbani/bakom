import { can, requireUser } from "@/lib/auth";
import { assignedUnits } from "@/lib/queries/org";
import { AssignDrawerButton, type AssignProps } from "./AssignDrawer";

/**
 * "Tugaskan" for any action card (Overview Arahan, Isu kritis recommendations, the /org matrix). Server component:
 * reads the current assignment and the viewer's tugaskan_aksi capability, then renders the client drawer button.
 * Inside a client component, render `AssignDrawerButton` with `assignedUnit` and `canAssign` instead.
 */
export async function AssignButton(props: AssignProps) {
  const [user, assigned] = await Promise.all([
    requireUser(),
    assignedUnits(props.editionDate),
  ]);
  return (
    <AssignDrawerButton
      {...props}
      assignedUnit={assigned[`${props.source}:${props.sourceRef}`] ?? null}
      canAssign={can(user, "tugaskan_aksi")}
    />
  );
}
