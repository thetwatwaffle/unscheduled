import { supabase } from "@/integrations/supabase/client";
import { NO_PRIORITY, readVoicePriority, type VoicePrioritySource } from "./voice-priority";

/** The priority speaker of one voice room, straight from the database, which decides who may ask and who may give. */
export function voicePrioritySource(room: () => string | null): VoicePrioritySource {
  return {
    load: async () => {
      const name = room();
      if (!name) return NO_PRIORITY;
      const { data, error } = await supabase.rpc("voice_priority_speaker", { _room: name });
      if (error) throw new Error("The priority speaker could not be loaded.");
      return readVoicePriority(data);
    },
    give: async (userId) => {
      const name = room();
      if (!name) return NO_PRIORITY;
      // The database takes "nobody" as: back to the default speaker. The generated types don't show that the id may be empty.
      const { data, error } = await supabase.rpc("set_voice_priority_speaker", { _room: name, _user_id: userId as string });
      if (error) throw new Error("The priority speaker could not be changed.");
      return readVoicePriority(data);
    },
  };
}
