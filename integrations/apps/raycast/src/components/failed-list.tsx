import {
  describeError,
  lacksPermission,
  ScratchpadError,
} from "@integrations/apps/raycast/src/helpers/api";
import { askToSignInAgain, failed } from "@integrations/apps/raycast/src/helpers/failures";
import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";

/** In place of a list that couldn't be read: why, and what to do about it. */
export function FailedList({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, message } = describeError(error);
  // Signed out, trying again opens the consent screen.
  const signedOut = error instanceof ScratchpadError && error.status === 401;
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={message}
      actions={
        <ActionPanel>
          {lacksPermission(error) ? (
            <Action
              title="Sign in Again"
              icon={Icon.Person}
              onAction={() => void askToSignInAgain(failed(error, onRetry), onRetry)}
            />
          ) : (
            <Action
              title={signedOut ? "Sign in" : "Try Again"}
              icon={signedOut ? Icon.Person : Icon.ArrowClockwise}
              onAction={onRetry}
            />
          )}
          <Action
            title="Change Server…"
            icon={Icon.Gear}
            onAction={() => void openExtensionPreferences()}
          />
        </ActionPanel>
      }
    />
  );
}
