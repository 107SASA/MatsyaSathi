import { Link } from "@tanstack/react-router";
import { Icon } from "./Icon";

const items = [
  { to: "/home", icon: "home", label: "Home" },
  { to: "/learning", icon: "school", label: "Learning" },
  { to: "/consult", icon: "medical_services", label: "Consult" },
  { to: "/profile", icon: "person", label: "Profile" },
] as const;

export function BottomNav() {
  return (
    <nav className="nav-glass fixed bottom-0 left-0 z-50 flex h-[84px] w-full items-center justify-around rounded-t-3xl pb-safe">
      {items.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          className="relative flex flex-col items-center justify-center text-white/60 transition-all hover:text-white active:scale-90"
          activeProps={{ className: "text-white" }}
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <div className="absolute inset-0 -z-10 scale-125 rounded-full bg-white/20 blur-sm" />
              )}
              <Icon name={item.icon} filled={isActive} className="drop-shadow-md" />
              <span className="mt-1 text-label-sm">{item.label}</span>
            </>
          )}
        </Link>
      ))}
    </nav>
  );
}
