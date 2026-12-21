import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchTelegram, type TelegramStatus } from "@/api/telegram";
import TelegramConnect from "./TelegramConnect";
import TelegramIcon from "./TelegramIcon";

/** Профиль → Telegram: connect, choose topics, disconnect. Hidden when the school has no bot. */
const TelegramSettingsCard = () => {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  useEffect(() => {
    fetchTelegram().then(setStatus).catch(() => {});
  }, []);
  if (!status?.enabled) return null;
  return (
    <Card variant="glass" className="mt-6">
      <CardHeader>
        <CardTitle className="font-display text-lg flex items-center gap-2">
          <TelegramIcon className="w-5 h-5 text-[#2aabee]" />
          Telegram
        </CardTitle>
      </CardHeader>
      <CardContent>
        <TelegramConnect key={String(status.connected)} status={status} onChange={setStatus} />
      </CardContent>
    </Card>
  );
};

export default TelegramSettingsCard;
