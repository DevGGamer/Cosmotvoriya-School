import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { resetClientPassword } from "@/api/clients";
import { Copy, KeyRound } from "lucide-react";

/** Manager resets a student's / parent's password; the new one is shown once to pass on. */
const ResetPasswordButton = ({ userId, name }: { userId: string; name: string }) => {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ login: string; newPassword: string } | null>(null);

  const reset = async () => {
    setBusy(true);
    try {
      setResult(await resetClientPassword(userId));
    } catch (e) {
      toast({ title: "Не получилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(`Логин: ${result.login}\nПароль: ${result.newPassword}`);
      toast({ title: "Скопировано" });
    } catch {
      toast({ title: "Скопируйте вручную", variant: "destructive" });
    }
  };

  return (
    <AlertDialog onOpenChange={(open) => !open && setResult(null)}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground">
          <KeyRound className="w-3.5 h-3.5 mr-1" /> Сбросить пароль
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        {result ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Новый пароль для {name}</AlertDialogTitle>
              <AlertDialogDescription>
                Передайте его семье. Больше он нигде не покажется — после закрытия окна узнать его нельзя.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="rounded-lg border border-border bg-card/60 p-4 font-mono text-base space-y-1">
              <div>Логин: {result.login}</div>
              <div>Пароль: {result.newPassword}</div>
            </div>
            <AlertDialogFooter>
              <Button variant="outline" onClick={copy}>
                <Copy className="w-4 h-4 mr-2" /> Скопировать
              </Button>
              <AlertDialogAction>Готово</AlertDialogAction>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Сбросить пароль для {name}?</AlertDialogTitle>
              <AlertDialogDescription>
                Старый пароль перестанет работать, а на всех устройствах произойдёт выход из кабинета.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Отмена</AlertDialogCancel>
              <Button variant="cosmic" disabled={busy} onClick={reset}>
                {busy ? "Сбрасываем…" : "Сбросить"}
              </Button>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default ResetPasswordButton;
