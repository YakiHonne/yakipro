import { createSlice } from "@reduxjs/toolkit";

const publishersSlice = createSlice({
  name: "publishers",
  initialState: {
    toPublish: false,
    isPublishing: false,
  },
  reducers: {
    setToPublish: (state, action) => {
      state.toPublish = action.payload;
    },
    setIsPublishing: (state, action) => {
      state.isPublishing = action.payload;
    },
  },
});

export const { setToPublish, setIsPublishing } = publishersSlice.actions;

export const PublishersReducer = publishersSlice.reducer;
