import { Avatar, AvatarCredit } from "@/components/ui";
import type { OfficialDetail } from "@/lib/queries/people";

/** Profile header portrait for /tokoh/[slug]: 64px avatar with its Commons credit underneath. */
export function OfficialPortrait({ official }: { official: OfficialDetail }) {
  return (
    <figure className="flex items-center gap-3 md:flex-col md:items-end">
      <Avatar name={official.name} images={official} size={64} />
      <figcaption className="max-w-[16rem] md:text-right">
        <AvatarCredit images={official} />
      </figcaption>
    </figure>
  );
}
