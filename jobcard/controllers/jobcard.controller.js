const jobcardService = require("../services/jobcard.service");

class JobCardController {
  async previewOrderNo(req, res, next) {
    try {
      const branchId = req.query.branchId || req.user?.branchId || null;
      const data = await jobcardService.previewNextOrderNo(branchId);
      return res.json({ success: true, data });
    } catch (err) {
      return next(err);
    }
  }

  async listMasters(req, res, next) {
    try {
      const data = await jobcardService.listMasters(req.query);
      return res.json({ success: true, data });
    } catch (err) {
      return next(err);
    }
  }

  async createMaster(req, res, next) {
    try {
      const data = await jobcardService.createMaster(req.body);
      return res.status(201).json({ success: true, data, message: "Master item created." });
    } catch (err) {
      return next(err);
    }
  }

  async updateMaster(req, res, next) {
    try {
      const data = await jobcardService.updateMaster(req.params.id, req.body);
      if (!data) return res.status(404).json({ success: false, message: "Master item not found." });
      return res.json({ success: true, data, message: "Master item updated." });
    } catch (err) {
      return next(err);
    }
  }

  async deleteMaster(req, res, next) {
    try {
      const data = await jobcardService.deleteMaster(req.params.id);
      if (!data) return res.status(404).json({ success: false, message: "Master item not found." });
      return res.json({ success: true, message: "Master item removed." });
    } catch (err) {
      return next(err);
    }
  }

  async bulkImportMasters(req, res, next) {
    try {
      const { category, rows, replaceExisting } = req.body || {};
      const result = await jobcardService.bulkImportMasters(category, rows, Boolean(replaceExisting));
      return res.json({
        success: true,
        data: result,
        message: `Imported ${result.insertedCount} ${category} master items.`,
      });
    } catch (err) {
      return next(err);
    }
  }

  async createJobCard(req, res, next) {
    try {
      const data = await jobcardService.createJobCard(req.body, req.user);
      return res.status(201).json({
        success: true,
        data,
        message: `Job Card ${data.orderNo} created successfully.`,
      });
    } catch (err) {
      return next(err);
    }
  }

  async listJobCards(req, res, next) {
    try {
      const data = await jobcardService.listJobCards(req.query, req.user);
      return res.json({ success: true, data });
    } catch (err) {
      return next(err);
    }
  }

  async getJobCardById(req, res, next) {
    try {
      const data = await jobcardService.getJobCardById(req.params.id);
      if (!data) return res.status(404).json({ success: false, message: "Job Card not found." });
      return res.json({ success: true, data });
    } catch (err) {
      return next(err);
    }
  }

  async submitEstimate(req, res, next) {
    try {
      const data = await jobcardService.submitEstimateForJobCard(req.params.id, req.body);
      return res.json({ success: true, data, message: "Estimate submitted for approval." });
    } catch (err) {
      return next(err);
    }
  }

  async approveEstimate(req, res, next) {
    try {
      const data = await jobcardService.approveEstimateForJobCard(req.params.id, req.body);
      return res.json({ success: true, data, message: "Estimate approved." });
    } catch (err) {
      return next(err);
    }
  }

  async rejectEstimate(req, res, next) {
    try {
      const data = await jobcardService.rejectEstimateForJobCard(req.params.id, req.body);
      return res.json({ success: true, data, message: "Estimate rejected." });
    } catch (err) {
      return next(err);
    }
  }

  async deleteJobCard(req, res, next) {
    try {
      const data = await jobcardService.softDeleteJobCard(req.params.id, req.user);
      if (!data) return res.status(404).json({ success: false, message: "Job Card not found." });
      return res.json({ success: true, data, message: "Order deleted successfully." });
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = new JobCardController();
