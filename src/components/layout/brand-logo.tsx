import Image from "next/image";
import Link from "next/link";

import { cn } from "@/lib/utils";

type BrandLogoProps = {
  href?: string;
  compact?: boolean;
  className?: string;
};

export function BrandLogo({ href = "/", compact = false, className }: BrandLogoProps) {
  const content = (
    <div className={cn("relative", compact ? "h-[56px] w-[175px] sm:h-[64px] sm:w-[210px]" : "h-[96px] w-[290px] sm:h-[118px] sm:w-[350px]", className)}>
      <Image
        src="/brand/alma-mater-logo-master.png"
        alt="ALMA MATER - El arte de creer"
        fill
        priority
        className="object-contain object-left"
        sizes={compact ? "210px" : "350px"}
      />
    </div>
  );

  return (
    <Link href={href} aria-label="Ir al inicio de ALMA MATER" className="inline-flex max-w-full items-center">
      {content}
    </Link>
  );
}
