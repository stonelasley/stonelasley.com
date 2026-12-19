import Link from "next/link";
import { Container } from "./Container";
import { SocialNav } from "./SocialNav";
import { ThemeToggle } from "./ThemeToggle";
import { PrivacyChoicesButton } from "./PrivacyChoicesButton";
import { gtm } from "@/lib/gtm";
import { siteConfig } from "@/site.config";

export function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-muted/40 mt-auto print:hidden">
      <Container>
        <div className="py-12 md:py-16">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <div>
              <h3 className="text-body mb-4 font-semibold">{siteConfig.name}</h3>
              <p className="text-muted-foreground text-small max-w-xs">{siteConfig.description}</p>
              <Link
                href="/lab"
                className="text-muted-foreground hover:text-foreground text-small mt-4 inline-block underline underline-offset-4 transition-colors"
              >
                How this site is built
              </Link>
            </div>
            <div>
              <h3 className="text-body mb-4 font-semibold">Navigation</h3>
              <nav aria-label="Footer navigation">
                <ul className="space-y-2">
                  {siteConfig.nav.main.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="text-muted-foreground hover:text-foreground text-small transition-colors"
                      >
                        {item.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
            <div>
              <h3 className="text-body mb-4 font-semibold">Connect</h3>
              <SocialNav />
              <h3 className="text-body mt-8 mb-4 font-semibold">Theme</h3>
              <ThemeToggle />
            </div>
          </div>
          <div className="mt-12 flex flex-col items-center gap-2 md:flex-row md:justify-between">
            <p className="text-muted-foreground text-small text-center md:text-left">
              &copy; {currentYear} {siteConfig.name}. All rights reserved.
            </p>
            {gtm && <PrivacyChoicesButton />}
          </div>
        </div>
      </Container>
    </footer>
  );
}
