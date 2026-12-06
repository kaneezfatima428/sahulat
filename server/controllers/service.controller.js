import Service from '../models/Service.js';
import { asyncHandler } from '../middlewares/error.middleware.js';

export const listServices = asyncHandler(async (req, res) => {
  const { category, search } = req.query;
  const query = { isActive: true };

  if (category) {
    query.category = new RegExp(`^${String(category).trim()}$`, 'i');
  }
  if (search) {
    const regex = new RegExp(String(search).trim(), 'i');
    query.$or = [{ serviceName: regex }, { category: regex }, { serviceId: regex }];
  }

  const services = await Service.find(query).sort({ serviceId: 1 }).lean();
  const categories = await Service.distinct('category', { isActive: true });

  res.status(200).json({
    success: true,
    count: services.length,
    categories,
    services
  });
});
