import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, ChevronDown, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/contexts/AuthContext";
import api from "@/lib/api";

interface SearchResult { type: string; id: string; label: string; detail: string; href: string; }

export function TopNavbar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      setSearchError(false);
      api.get("/search", { params: { q: query }, signal: controller.signal })
        .then((response) => setSearchResults(response.data?.results || []))
        .catch((error) => {
          if (!controller.signal.aborted) { setSearchResults([]); setSearchError(true); }
        })
        .finally(() => { if (!controller.signal.aborted) setSearchLoading(false); });
    }, 250);

    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [search]);

  const schoolName =
    user?.schoolName ||
    (typeof user?.school === "object" ? user?.school?.schoolName : undefined) ||
    "My School";

  return (
    <header className="glass-navbar sticky top-0 z-30 flex h-16 items-center justify-between gap-4 px-6">
      <div className="flex items-center gap-4">
        <SidebarTrigger className="text-muted-foreground hover:text-primary transition-colors" />
        <div className="relative hidden md:block">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search students, teachers, classes..."
            value={search}
            onChange={(event) => setSearch(event.target.value.slice(0, 80))}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 120)}
            onKeyDown={(event) => { if (event.key === "Escape") { setSearch(""); setSearchFocused(false); } }}
            aria-label="Search students, teachers, and classes"
            autoComplete="off"
            maxLength={80}
            className="w-80 pl-9 bg-white border-[#FFE8D6] text-sm placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
          {searchFocused && search.trim().length >= 2 && (
            <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-xl border border-[#FFE8D6] bg-white shadow-xl">
              {searchLoading ? (
                <div className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Searching your school…</div>
              ) : searchResults.length ? searchResults.map((result) => (
                <button key={`${result.type}-${result.id}`} type="button" onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { navigate(result.href); setSearch(""); setSearchFocused(false); }}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-secondary/70 focus:bg-secondary/70 focus:outline-none">
                  <span className="mt-0.5 min-w-14 rounded-md bg-primary/10 px-2 py-1 text-center text-[10px] font-semibold uppercase text-primary">{result.type}</span>
                  <span className="min-w-0"><span className="block truncate text-sm font-medium text-foreground">{result.label}</span><span className="block truncate text-xs text-muted-foreground">{result.detail}</span></span>
                </button>
              )) : (
                <div className="px-4 py-3 text-sm text-muted-foreground">{searchError ? "Search is temporarily unavailable." : "No matching students, teachers, or classes."}</div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="hidden sm:flex items-center gap-2 rounded-lg border border-[#FFE8D6] bg-white px-3 py-1.5 text-sm cursor-pointer hover:bg-secondary transition-colors">
          <SchoolIcon className="h-4 w-4 text-primary" />
          <span className="text-foreground font-medium">{schoolName}</span>
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        </div>

        <div className="flex items-center gap-2 cursor-pointer">
          <Avatar className="h-8 w-8 ring-2 ring-primary/20">
            <AvatarImage src={user?.avatar} alt={user?.name} />
            <AvatarFallback className="orange-icon-bg text-primary text-xs font-medium">
              {user?.name?.split(" ").map(w => w[0]).join("") || "U"}
            </AvatarFallback>
          </Avatar>
        </div>
      </div>
    </header>
  );
}

function SchoolIcon(props: React.SVGProps<SVGSVGElement> & { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M14 22v-4a2 2 0 1 0-4 0v4"/><path d="m18 10 4 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8l4-2"/><path d="M18 5v17"/><path d="m4 6 8-4 8 4"/><path d="M6 5v17"/><circle cx="12" cy="9" r="2"/>
    </svg>
  );
}
