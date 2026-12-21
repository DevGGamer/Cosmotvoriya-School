import { useState, useEffect } from "react";
import TelegramSettingsCard from "@/components/telegram/TelegramSettingsCard";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { User, Camera, Calendar, Save, X, Video, KeyRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import api, { getApiErrorMessage } from "@/api";

const Profile = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, stats, refreshProfile } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    surname: "",
    email: "",
    birthDate: "",
    phone: "",
    avatar: "",
    meetingUrl: "",
  });

  useEffect(() => {
    if (!user) return;

    setFormData({
      name: user.name,
      surname: user.surname ?? "",
      email: user.email ?? "",
      birthDate: user.birthDate
        ? new Date(user.birthDate).toISOString().slice(0, 10)
        : "",
      phone: user.phone ?? "",
      avatar: user.avatar ?? "",
      meetingUrl: user.meetingUrl ?? "",
    });

    setAvatarPreview(user.avatar);
  }, [user]);

  useEffect(() => {
    return () => {
      if (avatarPreview?.startsWith("blob:")) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  if (!user || !stats) return null;

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const form = new FormData();

      form.append("name", formData.name);
      form.append("surname", formData.surname);
      form.append("email", formData.email);
      form.append("phone", formData.phone);
      form.append("birthDate", formData.birthDate);
      form.append("meetingUrl", formData.meetingUrl);

      if (avatarFile) {
        form.append("avatar", avatarFile);
      }

      await api.put("/api/profile", form);
      await refreshProfile();

      toast({
        title: "Профиль обновлён",
        description: "Ваши изменения успешно сохранены.",
      });

      navigate("/dashboard");
    } catch (err) {
      console.error(err);
      toast({
        title: "Ошибка",
        description: "Не удалось сохранить профиль",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancel = () => {
    navigate("/dashboard");
  };

  const [pwd, setPwd] = useState({ current: "", next: "" });
  const [pwdSaving, setPwdSaving] = useState(false);
  const changePassword = async () => {
    if (!pwd.current || pwd.next.length < 8) {
      toast({ title: "Введите текущий и новый пароль (мин. 8 символов)", variant: "destructive" });
      return;
    }
    setPwdSaving(true);
    try {
      await api.put("/api/profile/password", { currentPassword: pwd.current, newPassword: pwd.next });
      toast({ title: "Пароль изменён" });
      setPwd({ current: "", next: "" });
    } catch (err) {
      toast({ title: "Ошибка", description: getApiErrorMessage(err), variant: "destructive" });
    } finally {
      setPwdSaving(false);
    }
  };

  return (
    <DashboardLayout showBack title="Редактировать профиль">
      <div className="max-w-2xl mx-auto">
        <form onSubmit={handleSubmit}>
          {/* Avatar Section */}
          <Card variant="glow" className="mb-6">
            <CardContent className="p-6">
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="relative">
                  <div className="w-28 h-28 rounded-full overflow-hidden bg-gradient-to-br from-primary to-secondary flex items-center justify-center shadow-[0_0_40px_hsl(259_100%_59%/0.4)]">
                    {avatarPreview ? (
                      <img
                        src={avatarPreview}
                        alt="Avatar"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-14 h-14 text-primary-foreground" />
                    )}
                  </div>
                </div>
                <div className="text-center sm:text-left">
                  <h2 className="font-display font-bold text-xl text-foreground mb-1">
                    {user.name} {user.surname}
                  </h2>
                  <p className="text-muted-foreground text-sm mb-3">
                    Уровень {stats.level} • {stats.coins} монет
                  </p>
                  <Button variant="outline" size="sm" asChild>
                    <label className="cursor-pointer">
                      <Camera className="w-4 h-4 mr-2" />
                      Изменить аватар
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        onChange={handleAvatarChange}
                      />
                    </label>
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Student Info */}
          <Card variant="glass" className="mb-6">
            <CardHeader>
              <CardTitle className="font-display text-lg">
                Данные ученика
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">
                    Имя
                  </label>
                  <Input
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Введите имя"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">
                    Фамилия
                  </label>
                  <Input
                    name="surname"
                    value={formData.surname}
                    onChange={handleChange}
                    placeholder="Введите фамилию"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-muted-foreground" />
                  Дата рождения
                </label>
                <Input
                  name="birthDate"
                  type="date"
                  value={formData.birthDate}
                  onChange={handleChange}
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Email
                </label>
                <Input
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="email@example.com"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Телефон
                </label>
                <Input
                  name="phone"
                  type="tel"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="+7 (___) ___-__-__"
                />
              </div>
            </CardContent>
          </Card>

          {/* Online lessons — teachers only */}
          {user.role === "teacher" && (
            <Card variant="glass" className="mb-6">
              <CardHeader>
                <CardTitle className="font-display text-lg flex items-center gap-2">
                  <Video className="w-5 h-5 text-primary" />
                  Онлайн-занятия
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <label className="text-sm font-medium text-foreground">
                  Ссылка на занятие (Яндекс Телемост)
                </label>
                <Input
                  name="meetingUrl"
                  type="url"
                  value={formData.meetingUrl}
                  onChange={handleChange}
                  placeholder="https://telemost.yandex.ru/j/..."
                />
                <p className="text-xs text-muted-foreground">
                  Эта ссылка показывается ученикам на пробном занятии и в карточке курса.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-3">
            <Button
              type="submit"
              variant="cosmic"
              size="lg"
              className="sm:flex-1"
              disabled={isLoading}
            >
              {isLoading ? (
                <span className="animate-pulse">Сохраняем...</span>
              ) : (
                <>
                  <Save className="w-5 h-5 mr-2" />
                  Сохранить изменения
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleCancel}
            >
              <X className="w-5 h-5 mr-2" />
              Отмена
            </Button>
          </div>
        </form>

        {(user?.role === "parent" || user?.role === "student" || user?.role === "teacher") && <TelegramSettingsCard />}

        {/* Change password */}
        <Card variant="glass" className="mt-6">
          <CardHeader>
            <CardTitle className="font-display text-lg flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-primary" />
              Смена пароля
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Текущий пароль</label>
                <Input
                  type="password"
                  value={pwd.current}
                  onChange={(e) => setPwd((p) => ({ ...p, current: e.target.value }))}
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Новый пароль</label>
                <Input
                  type="password"
                  value={pwd.next}
                  onChange={(e) => setPwd((p) => ({ ...p, next: e.target.value }))}
                  placeholder="Минимум 8 символов"
                  maxLength={128}
                  autoComplete="new-password"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Не подойдут простые пароли вроде 12345678 или qwerty и пароли с вашим логином или именем.
              Надёжно и легко запомнить — 3–4 случайных слова.
            </p>
            <Button type="button" variant="outline" onClick={changePassword} disabled={pwdSaving}>
              <KeyRound className="w-4 h-4 mr-2" />
              {pwdSaving ? "Сохраняем…" : "Изменить пароль"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Profile;
