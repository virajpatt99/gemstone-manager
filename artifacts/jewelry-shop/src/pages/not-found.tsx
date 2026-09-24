import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { useLang } from "@/contexts/LangContext";

export default function NotFound() {
  const [, navigate] = useLocation();
  const { t } = useLang();

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background">
      <Card className="w-full max-w-md mx-4">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2">
            <AlertCircle className="h-8 w-8 text-destructive" />
            <h1 className="text-2xl font-bold">{t("pageNotFound")}</h1>
          </div>
          <button
            type="button"
            onClick={() => navigate("/")}
            className="mt-4 text-sm text-primary font-semibold"
          >
            {t("goHome")}
          </button>
        </CardContent>
      </Card>
    </div>
  );
}
