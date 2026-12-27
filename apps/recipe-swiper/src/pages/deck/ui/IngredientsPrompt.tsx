import { ShoppingCart } from "lucide-react";
import type { SyncShoppingList } from "@/shared/api";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import type { IngredientsOffer } from "../model/swipe-session";

export function IngredientsPrompt({
  offer,
  shoppingList,
  onAdd,
  onDismiss,
}: {
  offer: IngredientsOffer | null;
  shoppingList: SyncShoppingList | null;
  onAdd: () => void;
  onDismiss: () => void;
}) {
  return (
    <AlertDialog
      open={offer !== null}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Add the ingredients?</AlertDialogTitle>
          <AlertDialogDescription>
            {offer &&
              (shoppingList
                ? `Add ${offer.itemCount} ${offer.itemCount === 1 ? "ingredient" : "ingredients"} of ${offer.recipe.title} to ${shoppingList.Name}?`
                : "Waiting for the shopping lists to load…")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <HotkeyButton hotkey="Escape" variant="outline" onClick={onDismiss}>
            Don't add
          </HotkeyButton>
          <HotkeyButton
            hotkey="A"
            kbdClassName="bg-primary-foreground/20 text-primary-foreground"
            disabled={shoppingList === null}
            onClick={onAdd}
          >
            <ShoppingCart aria-hidden />
            Add
          </HotkeyButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
