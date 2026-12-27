import { z } from "zod";

export const EmailSchema = z.email().brand<"Email">();
export type Email = z.infer<typeof EmailSchema>;

export const PasswordSchema = z.string().min(1).brand<"Password">();
export type Password = z.infer<typeof PasswordSchema>;

export const UserNameSchema = z.string().min(1).brand<"UserName">();
export type UserName = z.infer<typeof UserNameSchema>;

export const AccessTokenSchema = z.string().min(1).brand<"AccessToken">();
export type AccessToken = z.infer<typeof AccessTokenSchema>;

export const TokenResponseSchema = z.object({
  access_token: AccessTokenSchema,
  expires_in: z.number().nullish(),
  userName: UserNameSchema.nullish(),
});

export const ErrorResponseSchema = z.object({
  error: z.string().nullish(),
  error_description: z.string().nullish(),
});

export const EntityIdSchema = z.guid().brand<"EntityId">();
export type EntityId = z.infer<typeof EntityIdSchema>;

export const RkTimestampSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,7})?Z$/u)
  .brand<"RkTimestamp">();
export type RkTimestamp = z.infer<typeof RkTimestampSchema>;

export function compareRkTimestamps(a: RkTimestamp, b: RkTimestamp): number {
  const [aSeconds = "", aFraction = ""] = a.slice(0, -1).split(".");
  const [bSeconds = "", bFraction = ""] = b.slice(0, -1).split(".");
  if (aSeconds !== bSeconds) return aSeconds < bSeconds ? -1 : 1;
  const aTicks = aFraction.padEnd(7, "0");
  const bTicks = bFraction.padEnd(7, "0");
  if (aTicks === bTicks) return 0;
  return aTicks < bTicks ? -1 : 1;
}

export function maxRkTimestamp(a: RkTimestamp, b: RkTimestamp): RkTimestamp {
  return compareRkTimestamps(a, b) >= 0 ? a : b;
}

export function previousRkTimestampTick(timestamp: RkTimestamp): RkTimestamp {
  const [seconds = "", fraction = ""] = timestamp.slice(0, -1).split(".");
  const ticks = Number(fraction.padEnd(7, "0"));
  if (ticks > 0)
    return RkTimestampSchema.parse(`${seconds}.${String(ticks - 1).padStart(7, "0")}Z`);
  const previousSecond = new Date(Date.parse(`${seconds}Z`) - 1000).toISOString().slice(0, 19);
  return RkTimestampSchema.parse(`${previousSecond}.9999999Z`);
}

export const SYNC_FROM_SCRATCH = RkTimestampSchema.parse("1601-01-01T00:00:00Z");

function lenientArray<T extends z.ZodType>(item: T) {
  return z
    .array(item)
    .nullable()
    .transform((items) => items ?? []);
}

export const SyncEntityBaseSchema = z.object({
  Id: EntityIdSchema,
  LastModified: RkTimestampSchema.nullable(),
  IsDeleted: z.boolean(),
});

export const CourseNameSchema = z.string().brand<"CourseName">();
export type CourseName = z.infer<typeof CourseNameSchema>;

export const SyncCourseSchema = SyncEntityBaseSchema.extend({
  Name: CourseNameSchema,
});
export type SyncCourse = z.infer<typeof SyncCourseSchema>;

export const RecipeTextSchema = z.string().brand<"RecipeText">();
export type RecipeText = z.infer<typeof RecipeTextSchema>;

export const MinutesSchema = z.number().int().nonnegative().brand<"Minutes">();
export type Minutes = z.infer<typeof MinutesSchema>;

export const MIN_RATING = 1;
export const MAX_RATING = 5;
export const RatingSchema = z.number().int().min(0).max(MAX_RATING).brand<"Rating">();
export type Rating = z.infer<typeof RatingSchema>;

export const Base64PhotoSchema = z.string().min(1).brand<"Base64Photo">();
export type Base64Photo = z.infer<typeof Base64PhotoSchema>;

const OptionalPhotoSchema = z
  .union([Base64PhotoSchema, z.literal("").transform(() => null)])
  .nullable();

export const SyncRecipeSchema = SyncEntityBaseSchema.extend({
  Title: RecipeTextSchema,
  Courses: lenientArray(CourseNameSchema),
  Source: RecipeTextSchema.nullable(),
  ServingSize: RecipeTextSchema.nullable(),
  PreparationTime: MinutesSchema,
  CookingTime: MinutesSchema,
  Ingredients: RecipeTextSchema.nullable(),
  Directions: RecipeTextSchema.nullable(),
  Notes: RecipeTextSchema.nullable(),
  Rating: z
    .number()
    .transform((rating) => Math.min(Math.max(Math.round(rating), 0), MAX_RATING))
    .pipe(RatingSchema),
  Photo: OptionalPhotoSchema,
  Photo1: OptionalPhotoSchema,
  Photo2: OptionalPhotoSchema,
  Photo3: OptionalPhotoSchema,
  Photo4: OptionalPhotoSchema,
  Photo5: OptionalPhotoSchema,
  Photo6: OptionalPhotoSchema,
  Photo7: OptionalPhotoSchema,
  Photo8: OptionalPhotoSchema,
  Photo9: OptionalPhotoSchema,
});
export type SyncRecipe = z.infer<typeof SyncRecipeSchema>;

export const SyncRecipeEntitySchema = SyncRecipeSchema.loose();
export type SyncRecipeEntity = z.infer<typeof SyncRecipeEntitySchema>;

export const RECIPE_PHOTO_KEYS = [
  "Photo",
  "Photo1",
  "Photo2",
  "Photo3",
  "Photo4",
  "Photo5",
  "Photo6",
  "Photo7",
  "Photo8",
  "Photo9",
] as const;
export const RecipePhotoKeySchema = z.enum(RECIPE_PHOTO_KEYS);
export type RecipePhotoKey = z.infer<typeof RecipePhotoKeySchema>;

export function syncEntityRequestSchema<T extends z.ZodType>(entity: T) {
  return z.object({
    MaxLastModified: RkTimestampSchema,
    SyncEntities: z.array(entity),
    LocalChangesIds: z.array(EntityIdSchema),
  });
}

export function syncEntityResponseSchema<T extends z.ZodType>(entity: T) {
  return z.object({
    UpdatedLocalItems: lenientArray(
      z.object({ Id: EntityIdSchema, LastModified: RkTimestampSchema }),
    ),
    UpdatedServerItems: lenientArray(entity),
    HasMoreUpdatedServerItems: z.boolean(),
    MaxLastModified: RkTimestampSchema,
  });
}

export const SyncEntityTypeSchema = z.enum([
  "Recipe",
  "Course",
  "Category",
  "Collection",
  "ShoppingList",
  "ShoppingListItem",
  "ShoppingListCategory",
  "ShoppingListCategoryItem",
  "Meal",
  "MealType",
  "MealPlanner",
  "Cookbook",
]);
export type SyncEntityType = z.infer<typeof SyncEntityTypeSchema>;

const AnySyncEntityRequestSchema = syncEntityRequestSchema(SyncEntityBaseSchema);

export type SyncRequest = Partial<
  Record<`${SyncEntityType}SyncEntityRequest`, z.infer<typeof AnySyncEntityRequestSchema> | null>
>;

export const ShoppingListNameSchema = z.string().brand<"ShoppingListName">();
export type ShoppingListName = z.infer<typeof ShoppingListNameSchema>;

export const PositionSchema = z.number().int().brand<"Position">();
export type Position = z.infer<typeof PositionSchema>;

export const ExternalListTypeSchema = z.number().int().brand<"ExternalListType">();
export type ExternalListType = z.infer<typeof ExternalListTypeSchema>;

export const SyncShoppingListSchema = SyncEntityBaseSchema.extend({
  Name: ShoppingListNameSchema,
  Position: PositionSchema,
  ExternalListType: ExternalListTypeSchema.nullable(),
  IsSyncedToExternalList: z.boolean().nullable(),
});
export type SyncShoppingList = z.infer<typeof SyncShoppingListSchema>;

export const ShoppingListItemNameSchema = z.string().brand<"ShoppingListItemName">();
export type ShoppingListItemName = z.infer<typeof ShoppingListItemNameSchema>;

export const SyncShoppingListItemSchema = SyncEntityBaseSchema.extend({
  Name: ShoppingListItemNameSchema,
  ShoppingListId: EntityIdSchema,
  IsChecked: z.boolean(),
  Position: PositionSchema,
  RecipeId: EntityIdSchema.nullable(),
  CheckedDate: RkTimestampSchema.nullable(),
  IsSyncedToExternalList: z.boolean().nullable(),
});
export type SyncShoppingListItem = z.infer<typeof SyncShoppingListItemSchema>;

export const ShoppingListCategoryNameSchema = z.string().brand<"ShoppingListCategoryName">();
export type ShoppingListCategoryName = z.infer<typeof ShoppingListCategoryNameSchema>;

export const SyncShoppingListCategorySchema = SyncEntityBaseSchema.extend({
  IsHidden: z.boolean(),
  Name: ShoppingListCategoryNameSchema,
  Position: PositionSchema,
});
export type SyncShoppingListCategory = z.infer<typeof SyncShoppingListCategorySchema>;

export const CategoryItemNameSchema = z.string().brand<"CategoryItemName">();
export type CategoryItemName = z.infer<typeof CategoryItemNameSchema>;

export const UsedCountSchema = z.number().int().nonnegative().brand<"UsedCount">();
export type UsedCount = z.infer<typeof UsedCountSchema>;

export const SyncShoppingListCategoryItemSchema = SyncEntityBaseSchema.extend({
  IsHidden: z.boolean(),
  Name: CategoryItemNameSchema,
  ShoppingListCategoryId: EntityIdSchema,
  IsUserItem: z.boolean(),
  UsedCount: UsedCountSchema,
});
export type SyncShoppingListCategoryItem = z.infer<typeof SyncShoppingListCategoryItemSchema>;

export const MealDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T/u)
  .brand<"MealDate">();
export type MealDate = z.infer<typeof MealDateSchema>;

export const MealTypeCodeSchema = z.number().int().brand<"MealTypeCode">();
export type MealTypeCode = z.infer<typeof MealTypeCodeSchema>;

export const MealTypeNameSchema = z.string().brand<"MealTypeName">();
export type MealTypeName = z.infer<typeof MealTypeNameSchema>;

export const MealTimeSchema = z.number().int().brand<"MealTime">();
export type MealTime = z.infer<typeof MealTimeSchema>;

export const MealColourSchema = z.number().int().brand<"MealColour">();
export type MealColour = z.infer<typeof MealColourSchema>;

export const MealScaleSchema = z.string().brand<"MealScale">();
export type MealScale = z.infer<typeof MealScaleSchema>;

export const MealNotesSchema = z.string().brand<"MealNotes">();
export type MealNotes = z.infer<typeof MealNotesSchema>;

export const SyncMealSchema = SyncEntityBaseSchema.extend({
  MealDate: MealDateSchema,
  MealType: MealTypeCodeSchema,
  Title: RecipeTextSchema,
  Position: PositionSchema,
  MealTypeName: MealTypeNameSchema.nullable(),
  MealTime: MealTimeSchema,
  Colour: MealColourSchema,
  Scale: MealScaleSchema.nullable(),
  Notes: MealNotesSchema.nullable(),
});
export type SyncMeal = z.infer<typeof SyncMealSchema>;
