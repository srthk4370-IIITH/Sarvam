import { BookOpen, Link2, MessageCircle, Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button, Panel } from "@/ui/kit";
import { NewClub } from "./Club";
import { Invite } from "./Friends";
import { PeopleSearch } from "./people";

/** "New" on both Community tabs: a message, a book club or an invite. */
export function NewMenu({ onMade }: { onMade?: () => void }) {
  const nav = useNavigate();
  const [making, setMaking] = useState<"" | "new" | "message" | "club" | "invite">("");
  return (
    <>
      <Button onClick={() => setMaking("new")}>
        <Plus size={13} /> New
      </Button>
      <Panel open={!!making} onClose={() => setMaking("")} title={making === "club" ? "Start a book club" : making === "message" ? "Message" : making === "invite" ? "Invite" : "New"}>
        {making === "new" && (
          <div className="flex flex-col gap-2">
            {(
              [
                ["message", "Message", MessageCircle],
                ["club", "Book club", BookOpen],
                ["invite", "Invite", Link2],
              ] as const
            ).map(([k, label, Icon]) => (
              <button key={k} type="button" onClick={() => setMaking(k)} className="flex items-center gap-3 rounded-xl border border-line bg-room-2/60 px-4 py-3 font-serif text-lg text-ivory hover:border-line-2">
                <Icon size={16} className="text-maroon-3" /> {label}
              </button>
            ))}
          </div>
        )}
        {making === "message" && <PeopleSearch listFriends onOpened={() => setMaking("")} />}
        {making === "invite" && <Invite />}
        {making === "club" && (
          <NewClub
            onDone={(c) => {
              setMaking("");
              onMade?.();
              nav(`/chats/${c.id}`);
            }}
          />
        )}
      </Panel>
    </>
  );
}
