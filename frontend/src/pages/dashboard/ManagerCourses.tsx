import { useEffect, useState } from "react";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { listCoursesAdmin, getLessonPlanUrl } from "@/api/courses";
import { getApiErrorMessage } from "@/api";
import { Download, Loader2, Coins } from "lucide-react";


const ManagerCourses = () => {
  const { toast } = useToast();
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listCoursesAdmin()
      .then(setCourses)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const downloadPlan = async (id: string) => {
    try {
      const { url } = await getLessonPlanUrl(id);
      window.open(url, "_blank");
    } catch (e) {
      toast({
        title: "План занятий недоступен",
        description: getApiErrorMessage(e, "Для этого курса план ещё не загружен"),
        variant: "destructive",
      });
    }
  };

  return (
    <DashboardLayout title="Каталог курсов">
      <p className="text-muted-foreground mb-6">Информация о курсах для работы с клиентами</p>
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {courses.map((c) => (
            <Card key={c.id} variant="glass">
              <CardContent className="p-5">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <VoxelPlanet seed={c.slug} from={c.colorFrom} to={c.colorTo} type={c.planetType} size={44} spin={false} />
                    <h3 className="font-display font-bold text-lg text-foreground">{c.title}</h3>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground mb-3">{c.description || "Без описания"}</p>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 font-bold text-foreground">
                    <Coins className="w-4 h-4 text-yellow-400" />
                    {c.price ? `${c.price.toLocaleString("ru-RU")} ₽` : "Цена не указана"}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => downloadPlan(c.id)}>
                    <Download className="w-4 h-4 mr-2" />
                    План занятий
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </DashboardLayout>
  );
};

export default ManagerCourses;
