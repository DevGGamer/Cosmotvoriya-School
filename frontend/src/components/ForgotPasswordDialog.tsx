import { Mail, MessageCircle, Phone } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SITE, telegramUrl } from "@/lib/site";

/**
 * Accounts are created by the school (no self sign-up, kids often have no email), so the
 * password is restored by the manager: they reset it in the client card and pass the new one on.
 */
const ForgotPasswordDialog = () => {
  const { phone, email, telegram } = SITE.contacts;
  const hasContacts = Boolean(phone || email || telegram);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="text-primary hover:text-primary/80 transition-colors">
          Забыли пароль?
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Как восстановить пароль</DialogTitle>
          <DialogDescription className="text-base text-muted-foreground pt-2">
            Пароль ученика и родителя восстанавливает менеджер школы. Напишите или позвоните ему, назовите
            имя ребёнка — он пришлёт новый пароль.
          </DialogDescription>
        </DialogHeader>
        {hasContacts ? (
          <ul className="space-y-3 text-base">
            {phone && (
              <li className="flex items-center gap-3">
                <Phone className="w-5 h-5 text-primary shrink-0" />
                <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="text-foreground hover:text-primary">
                  {phone}
                </a>
              </li>
            )}
            {email && (
              <li className="flex items-center gap-3">
                <Mail className="w-5 h-5 text-primary shrink-0" />
                <a href={`mailto:${email}`} className="text-foreground hover:text-primary">
                  {email}
                </a>
              </li>
            )}
            {telegram && (
              <li className="flex items-center gap-3">
                <MessageCircle className="w-5 h-5 text-primary shrink-0" />
                <a href={telegramUrl(telegram)} target="_blank" rel="noreferrer" className="text-foreground hover:text-primary">
                  @{telegram.replace(/^@/, "")}
                </a>
              </li>
            )}
          </ul>
        ) : (
          <p className="text-base text-foreground">
            Напишите менеджеру, который записывал вас на обучение, — в мессенджер или на номер, с которого он
            звонил.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ForgotPasswordDialog;
