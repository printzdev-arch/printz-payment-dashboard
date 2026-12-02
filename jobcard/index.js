module.exports = {
  models: {
    get JobCard() {
      return require("./models/JobCard");
    },
    get JobCardMaster() {
      return require("./models/JobCardMaster");
    },
  },
  routes: {
    get jobcard() {
      return require("./routes/jobcard.routes");
    },
  },
  services: {
    get jobcard() {
      return require("./services/jobcard.service");
    },
  },
};
