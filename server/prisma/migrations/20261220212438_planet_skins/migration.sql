-- AlterTable
ALTER TABLE "Achievement" ADD COLUMN     "planetSkin" TEXT;

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "planetType" TEXT;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "colorFrom" TEXT,
ADD COLUMN     "colorTo" TEXT,
ADD COLUMN     "planetType" TEXT;

-- AlterTable
ALTER TABLE "ShopItem" ADD COLUMN     "planetSkin" TEXT;

-- CreateTable
CREATE TABLE "UserPlanetSkin" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "skin" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserPlanetSkin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserPlanetSkin_userId_skin_key" ON "UserPlanetSkin"("userId", "skin");

-- AddForeignKey
ALTER TABLE "UserPlanetSkin" ADD CONSTRAINT "UserPlanetSkin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
