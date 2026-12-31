import { useRef, useState, type FormEvent } from "react";
import { request } from "./api";
import { commandSuggestions, type CommandSuggestion } from "./terminalCommands";
import { message, type Session, type Snippet } from "./types";
import { Button, Confirm } from "./ui";
import { History } from "lucide-react";

export function TerminalCommandBar({
  session,
  visible,
  snippets,
  workspaceId,
  production,
  notify,
  focusTerminal,
  beginInput,
  reportedHistory,
}: {
  session: Session;
  visible: boolean;
  snippets: Snippet[];
  workspaceId?: string;
  production?: boolean;
  notify: (text: string, error?: boolean) => void;
  focusTerminal: () => void;
  reportedHistory?: () => string[];
  beginInput?: () => (() => void) | undefined;
}) {
  const [command, setCommand] = useState("");
  const [review,setReview] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [showMatches, setShowMatches] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [sending, setSending] = useState(false);
  const pending = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const commandId = "command-" + session.id;
  const listId = "suggestions-" + session.id;
  const choices =
    visible && showMatches
      ? commandSuggestions(
          command,
          snippets,
          [...history, ...(reportedHistory?.() ?? [])],
          session.hostId,
          workspaceId,
        )
      : [];
  const selected = Math.min(highlight, choices.length - 1);
  const unresolved = /\{\{[^{}]*\}\}/.test(command);
  const disabled = session.status !== "connected";
  const hasHistory = history.length > 0 || Boolean(reportedHistory?.().length);
  function insert(choice: CommandSuggestion) {
    setCommand(choice.command);
    setShowMatches(false);
    input.current?.focus();
  }
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!visible || disabled || unresolved || !command.trim() || pending.current) return;
    if (production) {setReview(command);return;}
    void submit(command);
  }
  async function submit(draft:string) {
    if (
      draft !== command ||
      !visible ||
      disabled ||
      unresolved ||
      !command.trim() ||
      pending.current
    )
      return;
    const form = input.current?.form;
    pending.current = true;
    const finishInput = beginInput?.();
    setSending(true);
    setShowMatches(false);
    try {
      await request("ssh_write", { sessionId: session.id, data: draft + "\r" });
      setHistory((items) =>
        [draft, ...items.filter((item) => item !== draft)].slice(0, 100),
      );
      setCommand((value) => (value === draft ? "" : value));
      if (
        form?.isConnected &&
        form.contains(document.activeElement) &&
        input.current?.value === draft
      )
        focusTerminal();
    } catch (error) {
      notify(message(error), true);
    } finally {
      finishInput?.();
      pending.current = false;
      setSending(false);
    }
  }
  return (
    <form
      id={"command-composer-" + session.id}
      className="command-composer"
      style={{ display: visible ? "flex" : "none" }}
      onSubmit={(event) => void send(event)}
    >
      <Confirm open={visible && !!review} title="Send command to production?" danger
        description={session.name + "\n\n" + review} confirmLabel="Send to production"
        onClose={()=>setReview("")} onConfirm={()=>submit(review)} onCloseAutoFocus={event=>{event.preventDefault();input.current?.focus();}}/>
      <label htmlFor={commandId}>Command</label>
      <div className="terminal-command-field">
        <textarea
          ref={input}
          id={commandId}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={choices.length > 0}
          aria-controls={listId}
          aria-activedescendant={
            choices.length ? listId + "-" + selected : undefined
          }
          aria-describedby={unresolved ? commandId + "-hint" : undefined}
          rows={Math.min(5, command.split("\n").length)}
          value={command}
          placeholder="Type a command or find a snippet/history…"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          onBlur={() => setShowMatches(false)}
          onFocus={() => {
            if (command.trim() || hasHistory) setShowMatches(true);
          }}
          onChange={(event) => {
            setCommand(event.target.value);
            setHighlight(0);
            setShowMatches(true);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape" && choices.length) {
              event.preventDefault();
              setShowMatches(false);
            } else if (
              event.key === "Tab" &&
              !event.shiftKey &&
              choices.length
            ) {
              event.preventDefault();
              insert(choices[selected]);
            } else if (
              (event.key === "ArrowDown" || event.key === "ArrowUp") &&
              (choices.length || (!command && (history.length || reportedHistory?.().length)))
            ) {
              event.preventDefault();
              setShowMatches(true);
              setHighlight(
                choices.length
                  ? (selected +
                      choices.length +
                      (event.key === "ArrowDown" ? 1 : -1)) %
                      choices.length
                  : 0,
              );
            } else if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              if (!event.repeat) event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        {unresolved && (
          <small id={commandId + "-hint"} className="command-template-hint">
            Fill in the snippet variables before sending.
          </small>
        )}
        {choices.length > 0 && (
          <div className="terminal-suggestions">
            <div className="terminal-suggestions-caption">
              Suggestions <kbd>Tab to insert</kbd>
            </div>
            <div role="listbox" id={listId} aria-label="Command suggestions">
              {choices.map((item, index) => (
                <button
                  type="button"
                  role="option"
                  tabIndex={-1}
                  id={listId + "-" + index}
                  key={item.command}
                  aria-selected={selected === index}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => insert(item)}
                >
                  <span>{item.name || item.source}</span>
                  <code>{item.command}</code>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <Button type="button" disabled={disabled} title="Show command suggestions"
        aria-label="Command history suggestions" aria-expanded={choices.length > 0}
        onPointerDown={event => event.preventDefault()} onClick={() => {
          setHighlight(0);
          input.current?.focus(); setShowMatches(true);
        }}><History size={15}/></Button>
      <Button
        type="submit"
        disabled={disabled || !command.trim() || unresolved || sending}
      >
        Send
      </Button>
    </form>
  );
}
