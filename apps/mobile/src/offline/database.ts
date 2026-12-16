import { Database } from '@nozbe/watermelondb';
import { makeAdapter } from './adapter';
import { NoteModel } from './models/NoteModel';
import { DreamModel } from './models/DreamModel';
import { HabitLogModel } from './models/HabitLogModel';
import { MealEntryModel } from './models/MealEntryModel';
import { ExerciseModel } from './models/ExerciseModel';
import { WorkoutLogModel } from './models/WorkoutLogModel';
import { WorkoutExerciseModel } from './models/WorkoutExerciseModel';
import { WorkoutSetModel } from './models/WorkoutSetModel';
import { EventModel } from './models/EventModel';
import { PersonModel } from './models/PersonModel';
import { MentionModel } from './models/MentionModel';
import { WeightLogModel } from './models/WeightLogModel';
import { HabitModel } from './models/HabitModel';
import { EventCategoryModel } from './models/EventCategoryModel';
import { EventCompletionModel } from './models/EventCompletionModel';
import { RecipeModel } from './models/RecipeModel';
import { RecipeDraftModel } from './models/RecipeDraftModel';
import { FavoriteFoodModel } from './models/FavoriteFoodModel';
import { TaskModel } from './models/TaskModel';
import { PlaceModel } from './models/PlaceModel';
import { FactModel } from './models/FactModel';
import { CardModel } from './models/CardModel';
import { JobApplicationModel } from './models/JobApplicationModel';
import { JobInterviewModel } from './models/JobInterviewModel';
import { BattleModel } from './models/BattleModel';
import { ExamenLogModel } from './models/ExamenLogModel';
import { PracticeLearningModel } from './models/PracticeLearningModel';
import { LessonReadModel } from './models/LessonReadModel';
import { DailyActivityModel } from './models/DailyActivityModel';
import { WatchSessionModel } from './models/WatchSessionModel';
import { PruneKeepModel } from './models/PruneKeepModel';
import { RetreatModel } from './models/RetreatModel';
import { NoteGenreModel } from './models/NoteGenreModel';
import { WeightPhotoModel } from './models/WeightPhotoModel';
import { ExercisePhotoModel } from './models/ExercisePhotoModel';
import { XpEventModel } from './models/XpEventModel';
import { WeeklyQuestModel } from './models/WeeklyQuestModel';
import { ChapterModel } from './models/ChapterModel';
import { EnergyRatingModel } from './models/EnergyRatingModel';
import { JournalEntryModel } from './models/JournalEntryModel';

// SQLite on the phone; in memory on the web demo (adapter.web.ts).
const adapter = makeAdapter();

export const database = new Database({
  adapter,
  modelClasses: [
    NoteModel,
    DreamModel,
    HabitLogModel,
    MealEntryModel,
    EventModel,
    PersonModel,
    MentionModel,
    WeightLogModel,
    ExerciseModel,
    WorkoutLogModel,
    WorkoutExerciseModel,
    WorkoutSetModel,
    HabitModel,
    EventCategoryModel,
    EventCompletionModel,
    RecipeModel,
    RecipeDraftModel,
    FavoriteFoodModel,
    TaskModel,
    PlaceModel,
    FactModel,
    CardModel,
    JobApplicationModel,
    JobInterviewModel,
    BattleModel,
    ExamenLogModel,
    PracticeLearningModel,
    LessonReadModel,
    DailyActivityModel,
    WatchSessionModel,
    PruneKeepModel,
    RetreatModel,
    WeightPhotoModel,
    ExercisePhotoModel,
    XpEventModel,
    WeeklyQuestModel,
    ChapterModel,
    EnergyRatingModel,
    NoteGenreModel,
    JournalEntryModel,
  ],
});
