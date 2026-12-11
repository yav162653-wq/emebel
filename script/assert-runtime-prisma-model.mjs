import { Prisma } from "@prisma/client";

const productModel = Prisma.dmmf.datamodel.models.find(({ name }) => name === "Product");

if (!productModel) {
  throw new Error("Runtime Prisma Client is missing the Product model.");
}

const requiredFields = ["images", "materials"];
const missingFields = requiredFields.filter(
  (field) => !productModel.fields.some(({ name }) => name === field),
);

if (missingFields.length > 0) {
  throw new Error(
    `Runtime Prisma Product model is missing required fields: ${missingFields.join(", ")}`,
  );
}

console.log("Runtime Prisma Product model includes images and materials.");
