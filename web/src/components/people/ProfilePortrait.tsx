import Image from "next/image";
import { AvatarCredit, pickAvatar, type AvatarImages } from "@/components/ui/Avatar";
import { cn } from "@/lib/cn";

/** 480×600 portrait for a 160px avatar: same slug under /avatars/officials-lg/ (docs/avatars.md). */
export const largePortrait = (avatarPath: string) => avatarPath.replace(/^\/avatars\/officials\//, "/avatars/officials-lg/");

const SIZES = "(min-width: 768px) 240px, 160px";
const box = "w-40 md:w-60";

/**
 * Profile header picture: the official's portrait (4:5), else the institution logo on a light square card,
 * else nothing. The image credit sits under it, linked to the Commons file page.
 */
export function ProfilePortrait({ name, images }: { name: string; images: AvatarImages }) {
  const pick = pickAvatar(images);
  if (pick.kind === "initials") return null;
  const photo = pick.kind === "photo";
  return (
    <figure className={cn(box, "space-y-2")}>
      <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-1.5 shadow-1">
        {photo ? (
          <Image
            src={largePortrait(pick.src)}
            alt={name}
            width={480}
            height={600}
            sizes={SIZES}
            priority
            className="aspect-[4/5] w-full rounded-[var(--radius-md)] bg-sunken object-cover"
          />
        ) : (
          <Image
            src={pick.src}
            alt={name}
            width={160}
            height={160}
            sizes={SIZES}
            className="aspect-square w-full rounded-[var(--radius-md)] bg-white object-contain p-4"
          />
        )}
      </div>
      <figcaption>
        <AvatarCredit images={images} className="block" />
      </figcaption>
    </figure>
  );
}
